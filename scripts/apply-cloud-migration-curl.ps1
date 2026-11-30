$ErrorActionPreference = "Stop"

function Get-DotEnvValue([string] $Name) {
  foreach ($envFile in @(".env.local", ".env")) {
    if (-not (Test-Path -LiteralPath $envFile)) {
      continue
    }

    foreach ($line in Get-Content -LiteralPath $envFile) {
      if ($line -match "^$([regex]::Escape($Name))=(.*)$") {
        return $matches[1].Trim().Trim('"').Trim("'")
      }
    }
  }

  return $null
}

$databaseUrl = Get-DotEnvValue "TURSO_DATABASE_URL"
$authToken = Get-DotEnvValue "TURSO_AUTH_TOKEN"

if (-not $databaseUrl -or -not $authToken) {
  throw "Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env or .env.local."
}

$baseUrl = ($databaseUrl -replace "^libsql://", "https://").TrimEnd("/")
$endpoint = "$baseUrl/v2/pipeline"
$headers = @("Authorization: Bearer $authToken", "Content-Type: application/json")
$temporaryDirectory = Join-Path ([System.IO.Path]::GetTempPath()) "tier-maker-migration-$([guid]::NewGuid())"

New-Item -ItemType Directory -Path $temporaryDirectory | Out-Null

try {
  $checkPath = Join-Path $temporaryDirectory "check.json"
  $checkBody = @{ requests = @(
    @{ type = "execute"; stmt = @{ sql = "SELECT 1 AS connected"; args = @(); want_rows = $true } },
    @{ type = "close" }
  ) } | ConvertTo-Json -Depth 8 -Compress
  [System.IO.File]::WriteAllText($checkPath, $checkBody, [System.Text.UTF8Encoding]::new($false))
  $checkResponse = & curl.exe --silent --show-error --fail-with-body -X POST $endpoint -H $headers[0] -H $headers[1] --data-binary "@$checkPath"

  if ($LASTEXITCODE -ne 0 -or -not $checkResponse) {
    throw "Could not authenticate to Turso through the curl transport."
  }

  $migrationPath = Resolve-Path "migrations/001_cloud_schema.sql"
  $migrationBodyPath = Join-Path $temporaryDirectory "migration.json"
  $migrationBody = @{ requests = @(
    @{ type = "sequence"; sql = [System.IO.File]::ReadAllText($migrationPath) },
    @{ type = "close" }
  ) } | ConvertTo-Json -Depth 8 -Compress
  [System.IO.File]::WriteAllText($migrationBodyPath, $migrationBody, [System.Text.UTF8Encoding]::new($false))
  $migrationResponse = & curl.exe --silent --show-error --fail-with-body -X POST $endpoint -H $headers[0] -H $headers[1] --data-binary "@$migrationBodyPath"

  if ($LASTEXITCODE -ne 0 -or -not $migrationResponse) {
    throw "Turso rejected the cloud schema migration."
  }

  $parsedResponse = $migrationResponse | ConvertFrom-Json
  $errors = @($parsedResponse.results | Where-Object { $_.type -eq "error" })

  if ($errors.Count -gt 0) {
    throw "Turso returned an error while applying the cloud schema: $($errors[0] | ConvertTo-Json -Compress)"
  }

  Write-Output "Cloud schema applied through curl."
} finally {
  Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force -ErrorAction SilentlyContinue
}
