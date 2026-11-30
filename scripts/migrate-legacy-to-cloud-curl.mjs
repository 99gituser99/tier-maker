import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const databaseUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
const picturesDirectory = resolve(process.env.LEGACY_PICTURES_DIR ?? "pictures");
const blobPrefix = "tier-maker/legacy/";
const blobStoreId = blobToken?.split("_")[3];

if (!databaseUrl || !authToken || !blobToken) {
  throw new Error("Set TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, and BLOB_READ_WRITE_TOKEN before migration.");
}
if (!blobStoreId) {
  throw new Error("BLOB_READ_WRITE_TOKEN has an invalid format.");
}

const endpoint = `${databaseUrl.replace(/^libsql:\/\//, "https://").replace(/\/$/, "")}/v2/pipeline`;
const legacy = new PrismaClient();
const report = {
  startedAt: new Date().toISOString(),
  migratedGames: 0,
  migratedTiers: 0,
  reusedCovers: 0,
  uploadedCovers: 0,
  skippedCovers: [],
};

function hranaValue(value) {
  if (value === null || value === undefined) return { type: "null" };
  if (typeof value === "number") return { type: "integer", value: String(value) };
  return { type: "text", value: String(value) };
}

function step(sql, values = [], condition) {
  return {
    ...(condition ? { condition } : {}),
    stmt: {
      sql,
      args: values.map(hranaValue),
      named_args: [],
      want_rows: false,
    },
  };
}

function runCurl(args) {
  return new Promise((resolveCommand, rejectCommand) => {
    const process = spawn("curl.exe", args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    process.stdout.setEncoding("utf8");
    process.stderr.setEncoding("utf8");
    process.stdout.on("data", (chunk) => { stdout += chunk; });
    process.stderr.on("data", (chunk) => { stderr += chunk; });
    process.on("error", rejectCommand);
    process.on("close", (code) => {
      if (code === 0) {
        resolveCommand(stdout);
      } else {
        rejectCommand(new Error(`curl transport failed (exit ${code}): ${stderr.trim() || "no response"}`));
      }
    });
  });
}

async function tursoBatch(steps) {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "tier-maker-import-"));
  const requestPath = join(temporaryDirectory, "request.json");
  try {
    const body = {
      requests: [
        { type: "batch", batch: { steps } },
        { type: "close" },
      ],
    };
    await writeFile(requestPath, JSON.stringify(body), "utf8");
    const responseText = await runCurl([
      "--silent",
      "--show-error",
      "--fail-with-body",
      "--connect-timeout", "30",
      "--max-time", "180",
      "-X", "POST",
      endpoint,
      "-H", `Authorization: Bearer ${authToken}`,
      "-H", "Content-Type: application/json",
      "--data-binary", `@${requestPath}`,
    ]);
    const response = JSON.parse(responseText);
    const result = response.results?.[0];
    if (result?.type === "error") {
      throw new Error(`Turso rejected the import: ${result.error?.message ?? "unknown error"}`);
    }
    const stepErrors = result?.response?.result?.step_errors ?? [];
    const firstErrorIndex = stepErrors.findIndex((error) => error !== null);
    if (firstErrorIndex !== -1) {
      throw new Error(`Turso rejected import step ${firstErrorIndex}: ${stepErrors[firstErrorIndex]?.message ?? "unknown error"}`);
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

function blobHeaders() {
  return [
    "-H", `Authorization: Bearer ${blobToken}`,
    "-H", `x-vercel-blob-store-id: ${blobStoreId}`,
    "-H", "x-api-version: 13",
  ];
}

async function existingCovers(gameIds) {
  const covers = new Map();
  let cursor;
  do {
    const query = new URLSearchParams({ prefix: blobPrefix });
    if (cursor) query.set("cursor", cursor);
    const response = await runCurl([
      "--silent",
      "--show-error",
      "--fail-with-body",
      "--connect-timeout", "30",
      "--max-time", "90",
      "https://vercel.com/api/blob?" + query.toString(),
      ...blobHeaders(),
    ]);
    const page = JSON.parse(response);
    for (const blob of page.blobs) {
      for (const gameId of gameIds) {
        if (!covers.has(gameId) && blob.pathname.startsWith(`${blobPrefix}${gameId}-`)) {
          covers.set(gameId, blob.url);
        }
      }
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return covers;
}

async function uploadCover(game) {
  const pathname = `${blobPrefix}${game.id}-${game.filename}`;
  const response = await runCurl([
    "--silent",
    "--show-error",
    "--fail-with-body",
    "--connect-timeout", "30",
    "--max-time", "180",
    "-X", "PUT",
    `https://vercel.com/api/blob/?${new URLSearchParams({ pathname }).toString()}`,
    ...blobHeaders(),
    "-H", "x-vercel-blob-access: private",
    "-H", "x-add-random-suffix: 1",
    "-H", "x-content-type: application/octet-stream",
    "--upload-file", resolve(picturesDirectory, game.filename),
  ]);
  return JSON.parse(response).url;
}

try {
  console.log("Reading the local legacy database...");
  const [games, tiers, items] = await Promise.all([
    legacy.game.findMany({ orderBy: { createdAt: "asc" } }),
    legacy.tier.findMany({ orderBy: { position: "asc" } }),
    legacy.tierItem.findMany({ orderBy: { position: "asc" } }),
  ]);
  console.log(`Found ${games.length} games and ${tiers.length} tiers. Checking Vercel Blob...`);
  const covers = await existingCovers(games.map((game) => game.id));

  const legacyGameIds = new Set(games.map((game) => game.id));
  const legacyTierIds = new Set(tiers.map((tier) => tier.id));
  for (const item of items) {
    if (!legacyGameIds.has(item.gameId) || (item.tierId !== null && !legacyTierIds.has(item.tierId))) {
      throw new Error("The legacy database has a tier item with a missing game or tier.");
    }
  }

  const gamesWithCovers = [];
  for (const game of games) {
    let coverUrl = covers.get(game.id) ?? null;
    if (coverUrl) {
      report.reusedCovers += 1;
    } else {
      try {
        await readFile(resolve(picturesDirectory, game.filename));
        coverUrl = await uploadCover(game);
        report.uploadedCovers += 1;
      } catch (error) {
        report.skippedCovers.push({
          gameId: game.id,
          filename: game.filename,
          error: error instanceof Error ? error.message : "unknown error",
        });
      }
    }
    gamesWithCovers.push({ ...game, coverUrl });
  }

  const steps = [step("BEGIN IMMEDIATE")];
  let previousStep = 0;
  const append = (sql, values) => {
    steps.push(step(sql, values, { type: "ok", step: previousStep }));
    previousStep = steps.length - 1;
  };

  append(
    "INSERT INTO tier_lists (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = CURRENT_TIMESTAMP",
    ["default", "My tier list"],
  );
  append("DELETE FROM tier_list_games WHERE tier_list_id = ?", ["default"]);
  append("DELETE FROM tiers WHERE tier_list_id = ?", ["default"]);
  append("DELETE FROM games WHERE tier_list_id = ?", ["default"]);
  for (const tier of tiers) {
    append(
      "INSERT INTO tiers (id, tier_list_id, name, color, position) VALUES (?, ?, ?, ?, ?)",
      [tier.id, "default", tier.name, "#475569", tier.position],
    );
    report.migratedTiers += 1;
  }
  for (const game of gamesWithCovers) {
    append(
      "INSERT INTO games (id, tier_list_id, title, original_filename, cover_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [game.id, "default", game.title, game.filename, game.coverUrl, game.createdAt.toISOString()],
    );
    report.migratedGames += 1;
  }
  for (const item of items) {
    append(
      "INSERT INTO tier_list_games (id, tier_list_id, game_id, tier_id, position) VALUES (?, ?, ?, ?, ?)",
      [item.id || randomUUID(), "default", item.gameId, item.tierId, item.position],
    );
  }
  const commitStep = steps.length;
  steps.push(step("COMMIT", [], { type: "ok", step: previousStep }));
  steps.push(step("ROLLBACK", [], { type: "not", cond: { type: "ok", step: commitStep } }));

  await tursoBatch(steps);
} finally {
  await legacy.$disconnect();
}

report.finishedAt = new Date().toISOString();
await mkdir(resolve("backups"), { recursive: true });
const reportPath = resolve("backups", `migration-report-${Date.now()}.json`);
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ ...report, reportPath }, null, 2));
