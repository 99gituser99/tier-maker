import { createClient } from "@libsql/client";
import nextEnv from "@next/env";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

nextEnv.loadEnvConfig(process.cwd());

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  throw new Error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before applying the migration.");
}

const migration = await readFile(resolve("migrations/001_cloud_schema.sql"), "utf8");
const database = createClient({ url, authToken });
await database.executeMultiple(migration);
console.log("Cloud schema applied.");
