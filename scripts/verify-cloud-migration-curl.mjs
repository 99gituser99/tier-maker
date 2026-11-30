import { spawn } from "node:child_process";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const databaseUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!databaseUrl || !authToken) {
  throw new Error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before verification.");
}

const endpoint = `${databaseUrl.replace(/^libsql:\/\//, "https://").replace(/\/$/, "")}/v2/pipeline`;
const body = JSON.stringify({
  requests: [
    {
      type: "execute",
      stmt: {
        sql: "SELECT (SELECT COUNT(*) FROM games WHERE tier_list_id = 'default') AS games, (SELECT COUNT(*) FROM tiers WHERE tier_list_id = 'default') AS tiers, (SELECT COUNT(*) FROM tier_list_games WHERE tier_list_id = 'default') AS placements",
        args: [],
        named_args: [],
        want_rows: true,
      },
    },
    { type: "close" },
  ],
});

const responseText = await new Promise((resolve, reject) => {
  const process = spawn("curl.exe", [
    "--silent",
    "--show-error",
    "--fail-with-body",
    "--connect-timeout", "30",
    "--max-time", "90",
    "-X", "POST",
    endpoint,
    "-H", `Authorization: Bearer ${authToken}`,
    "-H", "Content-Type: application/json",
    "--data-binary", body,
  ], { windowsHide: true });
  let stdout = "";
  let stderr = "";
  process.stdout.setEncoding("utf8");
  process.stderr.setEncoding("utf8");
  process.stdout.on("data", (chunk) => { stdout += chunk; });
  process.stderr.on("data", (chunk) => { stderr += chunk; });
  process.on("error", reject);
  process.on("close", (code) => {
    if (code === 0) resolve(stdout);
    else reject(new Error(`curl verification failed (exit ${code}): ${stderr.trim() || "no response"}`));
  });
});

const row = JSON.parse(responseText).results?.[0]?.response?.result?.rows?.[0];
if (!row || row.length !== 3) {
  throw new Error("Turso returned an unexpected verification response.");
}

console.log(JSON.stringify({
  games: Number(row[0].value),
  tiers: Number(row[1].value),
  placements: Number(row[2].value),
}, null, 2));
