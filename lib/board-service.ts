import { randomUUID } from "node:crypto";
import type { Client, InValue, Transaction } from "@libsql/client";
import { deleteCover, uploadCover } from "@/lib/blob";
import { createDefaultTitleFromFilename, sanitizeFilename, validatePictureUpload } from "@/lib/pictures";
import { getDatabase } from "@/lib/turso";
import type { BoardGame, BoardSnapshot, BoardTier, ExportGame, ExportTier, ExportTierItem, TierListExport } from "@/lib/types";

const DEFAULT_TIER_LIST_ID = "default";
const DEFAULT_TIER_LIST_NAME = "My tier list";
const DEFAULT_TIER_COLOR = "#475569";
type Database = Client | Transaction;
type ImportPayload = Partial<TierListExport>;

function sql(database: Database, statement: string, args: InValue[] = []) {
  return database.execute({ sql: statement, args });
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown) {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

// Older boards can have missing or duplicate positions. Match the snapshot order.
async function normalizeGamePositions(transaction: Transaction) {
  await sql(transaction, `
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY tier_id ORDER BY position, id) - 1 AS idx
      FROM tier_list_games WHERE tier_list_id = ?
    )
    UPDATE tier_list_games AS item SET position = ranked.idx
    FROM ranked WHERE item.id = ranked.id AND item.position <> ranked.idx
  `, [DEFAULT_TIER_LIST_ID]);
}

async function ensureDefaultTierList(database: Database) {
  await sql(database, "INSERT INTO tier_lists (id, name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING", [DEFAULT_TIER_LIST_ID, DEFAULT_TIER_LIST_NAME]);
}

async function getNextPosition(database: Database, table: "tiers" | "tier_list_games", tierId?: string | null) {
  const statement = table === "tier_list_games"
    ? "SELECT COALESCE(MAX(position), -1) AS position FROM tier_list_games WHERE tier_list_id = ? AND tier_id IS ?"
    : "SELECT COALESCE(MAX(position), -1) AS position FROM tiers WHERE tier_list_id = ?";
  const result = await sql(database, statement, table === "tier_list_games" ? [DEFAULT_TIER_LIST_ID, tierId ?? null] : [DEFAULT_TIER_LIST_ID]);
  return numberValue(result.rows[0]?.position) + 1;
}

function toBoardGame(row: Record<string, unknown>): BoardGame {
  return { id: stringValue(row.id), title: typeof row.title === "string" ? row.title : null, filename: stringValue(row.original_filename), coverUrl: typeof row.cover_url === "string" ? row.cover_url : null };
}

export async function getBoardSnapshot(): Promise<BoardSnapshot> {
  const database = getDatabase();
  await ensureDefaultTierList(database);
  const [tiersResult, gamesResult, statsResult] = await Promise.all([
    sql(database, "SELECT id, name, color, position FROM tiers WHERE tier_list_id = ? ORDER BY position", [DEFAULT_TIER_LIST_ID]),
    sql(database, "SELECT tlg.tier_id, tlg.position, g.id, g.title, g.original_filename, g.cover_url FROM tier_list_games tlg JOIN games g ON g.id = tlg.game_id WHERE tlg.tier_list_id = ? ORDER BY tlg.tier_id, tlg.position, tlg.id", [DEFAULT_TIER_LIST_ID]),
    sql(database, "SELECT COUNT(*) AS database_count, SUM(CASE WHEN cover_url IS NOT NULL THEN 1 ELSE 0 END) AS cover_count FROM games WHERE tier_list_id = ?", [DEFAULT_TIER_LIST_ID]),
  ]);
  const itemsByTier = new Map<string, BoardGame[]>();
  const unranked: BoardGame[] = [];
  for (const row of gamesResult.rows) {
    const game = toBoardGame(row);
    const tierId = typeof row.tier_id === "string" ? row.tier_id : null;
    if (!tierId) unranked.push(game);
    else itemsByTier.set(tierId, [...(itemsByTier.get(tierId) ?? []), game]);
  }
  const tiers = tiersResult.rows.map<BoardTier>((row) => ({ id: stringValue(row.id), name: stringValue(row.name), color: stringValue(row.color) || DEFAULT_TIER_COLOR, position: numberValue(row.position), items: itemsByTier.get(stringValue(row.id)) ?? [] }));
  const stats = statsResult.rows[0];
  return { tiers, unranked, pictureStats: { databaseCount: numberValue(stats?.database_count), filesystemCount: numberValue(stats?.cover_count) } };
}

async function inWriteTransaction<T>(callback: (transaction: Transaction) => Promise<T>) {
  const transaction = await getDatabase().transaction("write");
  try {
    const result = await callback(transaction);
    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
}

export async function createTier(name?: string) {
  const trimmedName = name?.trim();
  if (trimmedName && trimmedName.length > 100) throw new Error("Tier name is too long.");
  return inWriteTransaction(async (transaction) => {
    await ensureDefaultTierList(transaction);
    const position = await getNextPosition(transaction, "tiers");
    const tier = { id: randomUUID(), name: trimmedName || `Рівень ${position + 1}`, color: DEFAULT_TIER_COLOR, position };
    await sql(transaction, "INSERT INTO tiers (id, tier_list_id, name, color, position) VALUES (?, ?, ?, ?, ?)", [tier.id, DEFAULT_TIER_LIST_ID, tier.name, tier.color, tier.position]);
    return tier;
  });
}

export async function updateTier(tierId: string, name: string, color: string) {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Назва рівня не може бути порожньою.");
  if (trimmedName.length > 100 || !/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("Некоректні дані рівня.");
  const result = await sql(getDatabase(), "UPDATE tiers SET name = ?, color = ? WHERE id = ? AND tier_list_id = ?", [trimmedName, color, tierId, DEFAULT_TIER_LIST_ID]);
  if (result.rowsAffected !== 1) throw new Error("Рівень не знайдено.");
  return { id: tierId, name: trimmedName, color, position: 0 };
}

export async function deleteTier(tierId: string) {
  await inWriteTransaction(async (transaction) => {
    await normalizeGamePositions(transaction);
    const tierResult = await sql(transaction, "SELECT position FROM tiers WHERE id = ? AND tier_list_id = ?", [tierId, DEFAULT_TIER_LIST_ID]);
    const tier = tierResult.rows[0];
    if (!tier) throw new Error("Рівень не знайдено.");
    const start = await getNextPosition(transaction, "tier_list_games", null);
    await sql(transaction, "UPDATE tier_list_games SET tier_id = NULL, position = position + ? WHERE tier_list_id = ? AND tier_id = ?", [start, DEFAULT_TIER_LIST_ID, tierId]);
    await sql(transaction, "DELETE FROM tiers WHERE id = ? AND tier_list_id = ?", [tierId, DEFAULT_TIER_LIST_ID]);
    await sql(transaction, "UPDATE tiers SET position = position - 1 WHERE tier_list_id = ? AND position > ?", [DEFAULT_TIER_LIST_ID, numberValue(tier.position)]);
  });
}

export async function reorderTiers(tierIds: string[]) {
  await inWriteTransaction(async (transaction) => {
    const result = await sql(transaction, "SELECT id FROM tiers WHERE tier_list_id = ?", [DEFAULT_TIER_LIST_ID]);
    const currentIds = new Set(result.rows.map((row) => stringValue(row.id)));
    if (currentIds.size !== tierIds.length || new Set(tierIds).size !== tierIds.length || tierIds.some((id) => !currentIds.has(id))) throw new Error("Invalid tier order.");
    await Promise.all(tierIds.map((id, position) => sql(transaction, "UPDATE tiers SET position = ? WHERE id = ? AND tier_list_id = ?", [position, id, DEFAULT_TIER_LIST_ID])));
  });
}

export async function moveGame(gameId: string, tierId: string | null, position: number) {
  if (!Number.isInteger(position) || position < 0) throw new Error("Invalid game position.");
  await inWriteTransaction(async (transaction) => {
    await normalizeGamePositions(transaction);
    const itemResult = await sql(transaction, "SELECT tier_id, position FROM tier_list_games WHERE game_id = ? AND tier_list_id = ?", [gameId, DEFAULT_TIER_LIST_ID]);
    const item = itemResult.rows[0];
    if (!item) throw new Error("Гру не знайдено.");
    if (tierId && !(await sql(transaction, "SELECT id FROM tiers WHERE id = ? AND tier_list_id = ?", [tierId, DEFAULT_TIER_LIST_ID])).rows[0]) throw new Error("Рівень призначення не знайдено.");
    const sourceTierId = typeof item.tier_id === "string" ? item.tier_id : null;
    const sourcePosition = numberValue(item.position);
    const countResult = await sql(transaction, "SELECT COUNT(*) AS count FROM tier_list_games WHERE tier_list_id = ? AND tier_id IS ?", [DEFAULT_TIER_LIST_ID, tierId]);
    const nextPosition = clamp(position, 0, sourceTierId === tierId ? Math.max(numberValue(countResult.rows[0]?.count) - 1, 0) : numberValue(countResult.rows[0]?.count));
    if (sourceTierId === tierId) {
      if (nextPosition === sourcePosition) return;
      if (nextPosition > sourcePosition) {
        await sql(transaction, "UPDATE tier_list_games SET position = position - 1 WHERE tier_list_id = ? AND tier_id IS ? AND position > ? AND position <= ?", [DEFAULT_TIER_LIST_ID, sourceTierId, sourcePosition, nextPosition]);
      } else {
        await sql(transaction, "UPDATE tier_list_games SET position = position + 1 WHERE tier_list_id = ? AND tier_id IS ? AND position >= ? AND position < ?", [DEFAULT_TIER_LIST_ID, sourceTierId, nextPosition, sourcePosition]);
      }
    } else {
      await sql(transaction, "UPDATE tier_list_games SET position = position - 1 WHERE tier_list_id = ? AND tier_id IS ? AND position > ?", [DEFAULT_TIER_LIST_ID, sourceTierId, sourcePosition]);
      await sql(transaction, "UPDATE tier_list_games SET position = position + 1 WHERE tier_list_id = ? AND tier_id IS ? AND position >= ?", [DEFAULT_TIER_LIST_ID, tierId, nextPosition]);
    }
    await sql(transaction, "UPDATE tier_list_games SET tier_id = ?, position = ? WHERE game_id = ? AND tier_list_id = ?", [tierId, nextPosition, gameId, DEFAULT_TIER_LIST_ID]);
  });
}

export async function uploadPicture(formData: FormData) {
  const file = formData.get("file");
  const requestedTitle = formData.get("title");
  if (!(file instanceof File)) throw new Error("Файл зображення не завантажено.");
  const contentType = await validatePictureUpload(file);
  const filename = sanitizeFilename(file.name);
  if (!filename) throw new Error("Непідтримувана або некоректна назва файлу.");
  if (typeof requestedTitle === "string" && requestedTitle.trim().length > 160) throw new Error("Game title is too long.");
  const gameId = randomUUID();
  const uploaded = await uploadCover(`tier-maker/covers/${gameId}-${filename}`, file, contentType);
  try {
    await inWriteTransaction(async (transaction) => {
      await ensureDefaultTierList(transaction);
      const position = await getNextPosition(transaction, "tier_list_games", null);
      await sql(transaction, "INSERT INTO games (id, tier_list_id, title, original_filename, cover_url) VALUES (?, ?, ?, ?, ?)", [gameId, DEFAULT_TIER_LIST_ID, typeof requestedTitle === "string" && requestedTitle.trim() ? requestedTitle.trim() : createDefaultTitleFromFilename(filename), filename, uploaded.url]);
      await sql(transaction, "INSERT INTO tier_list_games (id, tier_list_id, game_id, tier_id, position) VALUES (?, ?, ?, NULL, ?)", [randomUUID(), DEFAULT_TIER_LIST_ID, gameId, position]);
    });
  } catch (error) {
    await deleteCover(uploaded.url).catch(() => undefined);
    throw error;
  }
  return getBoardSnapshot();
}

export async function deleteGame(gameId: string) {
  const gameResult = await sql(getDatabase(), "SELECT cover_url FROM games WHERE id = ? AND tier_list_id = ?", [gameId, DEFAULT_TIER_LIST_ID]);
  const game = gameResult.rows[0];
  if (!game) throw new Error("Гру не знайдено.");
  await inWriteTransaction(async (transaction) => {
    await sql(transaction, "DELETE FROM games WHERE id = ? AND tier_list_id = ?", [gameId, DEFAULT_TIER_LIST_ID]);
    await normalizeGamePositions(transaction);
  });
  if (typeof game.cover_url === "string") await deleteCover(game.cover_url);
  return getBoardSnapshot();
}

export async function updateGameTitle(gameId: string, title: string) {
  const trimmedTitle = title.trim();

  if (!trimmedTitle) {
    throw new Error("Назва гри не може бути порожньою.");
  }

  if (trimmedTitle.length > 160) {
    throw new Error("Назва гри занадто довга.");
  }

  const result = await sql(
    getDatabase(),
    "UPDATE games SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tier_list_id = ?",
    [trimmedTitle, gameId, DEFAULT_TIER_LIST_ID],
  );

  if (result.rowsAffected !== 1) {
    throw new Error("Гру не знайдено.");
  }

  return trimmedTitle;
}

export async function getGameCoverUrl(gameId: string) {
  const result = await sql(getDatabase(), "SELECT cover_url FROM games WHERE id = ? AND tier_list_id = ?", [gameId, DEFAULT_TIER_LIST_ID]);
  return typeof result.rows[0]?.cover_url === "string" ? result.rows[0].cover_url : null;
}

export async function syncPicturesFromFilesystem() {
  return getBoardSnapshot();
}

export async function exportTierList(): Promise<TierListExport> {
  const database = getDatabase();
  const [gamesResult, tiersResult, itemsResult] = await Promise.all([
    sql(database, "SELECT id, title, original_filename, cover_url, created_at FROM games WHERE tier_list_id = ? ORDER BY created_at", [DEFAULT_TIER_LIST_ID]),
    sql(database, "SELECT id, name, color, position FROM tiers WHERE tier_list_id = ? ORDER BY position", [DEFAULT_TIER_LIST_ID]),
    sql(database, "SELECT id, game_id, tier_id, position FROM tier_list_games WHERE tier_list_id = ? ORDER BY tier_id, position", [DEFAULT_TIER_LIST_ID]),
  ]);
  return { version: 1, exportedAt: new Date().toISOString(), games: gamesResult.rows.map<ExportGame>((row) => ({ id: stringValue(row.id), title: typeof row.title === "string" ? row.title : null, filename: stringValue(row.original_filename), coverUrl: typeof row.cover_url === "string" ? row.cover_url : null, createdAt: stringValue(row.created_at) })), tiers: tiersResult.rows.map<ExportTier>((row) => ({ id: stringValue(row.id), name: stringValue(row.name), color: stringValue(row.color), position: numberValue(row.position) })), tierItems: itemsResult.rows.map<ExportTierItem>((row) => ({ id: stringValue(row.id), gameId: stringValue(row.game_id), tierId: typeof row.tier_id === "string" ? row.tier_id : null, position: numberValue(row.position) })) };
}

export async function importTierList(payload: ImportPayload) {
  if (!Array.isArray(payload.games) || !Array.isArray(payload.tiers) || !Array.isArray(payload.tierItems)) throw new Error("Invalid import file.");
  const games = payload.games;
  const tiers = payload.tiers;
  const items = payload.tierItems;
  const gameIds = new Set(games.map((game) => game?.id));
  const tierIds = new Set(tiers.map((tier) => tier?.id));
  if (games.some((game) => !game || typeof game.id !== "string" || typeof game.filename !== "string") || tiers.some((tier) => !tier || typeof tier.id !== "string" || typeof tier.name !== "string") || items.some((item) => !item || typeof item.id !== "string" || typeof item.gameId !== "string" || !gameIds.has(item.gameId) || (item.tierId !== null && !tierIds.has(item.tierId)))) throw new Error("Invalid import data.");
  await inWriteTransaction(async (transaction) => {
    await ensureDefaultTierList(transaction);
    await sql(transaction, "DELETE FROM games WHERE tier_list_id = ?", [DEFAULT_TIER_LIST_ID]);
    for (const game of games) await sql(transaction, "INSERT INTO games (id, tier_list_id, title, original_filename, cover_url, created_at) VALUES (?, ?, ?, ?, ?, ?)", [game.id, DEFAULT_TIER_LIST_ID, game.title, game.filename, game.coverUrl ?? null, game.createdAt]);
    for (const tier of tiers) await sql(transaction, "INSERT INTO tiers (id, tier_list_id, name, color, position) VALUES (?, ?, ?, ?, ?)", [tier.id, DEFAULT_TIER_LIST_ID, tier.name.slice(0, 100), tier.color ?? DEFAULT_TIER_COLOR, tier.position]);
    for (const item of items) await sql(transaction, "INSERT INTO tier_list_games (id, tier_list_id, game_id, tier_id, position) VALUES (?, ?, ?, ?, ?)", [item.id, DEFAULT_TIER_LIST_ID, item.gameId, item.tierId, item.position]);
    await normalizeGamePositions(transaction);
  });
  return getBoardSnapshot();
}
