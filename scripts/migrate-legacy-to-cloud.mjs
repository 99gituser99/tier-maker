import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { createClient } from "@libsql/client";
import nextEnv from "@next/env";
import { put } from "@vercel/blob";

nextEnv.loadEnvConfig(process.cwd());

const databaseUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

if (!databaseUrl || !authToken || !blobToken) {
  throw new Error("Set TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, and BLOB_READ_WRITE_TOKEN before migration.");
}

const legacy = new PrismaClient();
const cloud = createClient({ url: databaseUrl, authToken });
const picturesDirectory = resolve(process.env.LEGACY_PICTURES_DIR ?? "pictures");
const report = { migratedGames: 0, migratedTiers: 0, skippedCovers: [], startedAt: new Date().toISOString() };

try {
  const [games, tiers, items] = await Promise.all([
    legacy.game.findMany({ orderBy: { createdAt: "asc" } }),
    legacy.tier.findMany({ orderBy: { position: "asc" } }),
    legacy.tierItem.findMany({ orderBy: { position: "asc" } }),
  ]);
  const transaction = await cloud.transaction("write");
  try {
    await transaction.execute({ sql: "INSERT INTO tier_lists (id, name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING", args: ["default", "My tier list"] });
    await transaction.execute({ sql: "DELETE FROM games WHERE tier_list_id = ?", args: ["default"] });
    for (const tier of tiers) {
      await transaction.execute({ sql: "INSERT INTO tiers (id, tier_list_id, name, color, position) VALUES (?, ?, ?, ?, ?)", args: [tier.id, "default", tier.name, "#475569", tier.position] });
      report.migratedTiers += 1;
    }
    for (const game of games) {
      let coverUrl = null;
      try {
        const bytes = await readFile(resolve(picturesDirectory, game.filename));
        const blob = await put(`tier-maker/legacy/${game.id}-${game.filename}`, bytes, { access: "private", addRandomSuffix: true, token: blobToken });
        coverUrl = blob.url;
      } catch (error) {
        report.skippedCovers.push({ gameId: game.id, filename: game.filename, error: error instanceof Error ? error.message : "unknown error" });
      }
      await transaction.execute({ sql: "INSERT INTO games (id, tier_list_id, title, original_filename, cover_url, created_at) VALUES (?, ?, ?, ?, ?, ?)", args: [game.id, "default", game.title, game.filename, coverUrl, game.createdAt.toISOString()] });
      report.migratedGames += 1;
    }
    for (const item of items) {
      await transaction.execute({ sql: "INSERT INTO tier_list_games (id, tier_list_id, game_id, tier_id, position) VALUES (?, ?, ?, ?, ?)", args: [item.id || randomUUID(), "default", item.gameId, item.tierId, item.position] });
    }
    await transaction.commit();
  } finally {
    transaction.close();
  }
} finally {
  await legacy.$disconnect();
}

report.finishedAt = new Date().toISOString();
await mkdir(resolve("backups"), { recursive: true });
const reportPath = resolve("backups", `migration-report-${Date.now()}.json`);
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ ...report, reportPath }, null, 2));
