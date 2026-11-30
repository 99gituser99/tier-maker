import "server-only";

import { createClient, type Client } from "@libsql/client";

declare global {
  var tierMakerDatabase: Client | undefined;
}

export function getDatabase() {
  if (globalThis.tierMakerDatabase) {
    return globalThis.tierMakerDatabase;
  }

  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (!url || !authToken) {
    throw new Error("Turso is not configured.");
  }

  const database = createClient({ url, authToken });
  globalThis.tierMakerDatabase = database;
  return database;
}
