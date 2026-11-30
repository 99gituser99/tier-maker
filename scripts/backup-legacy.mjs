import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { createHash } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const sourceDatabase = resolve(process.env.LEGACY_DATABASE_FILE ?? "prisma/dev.db");
const sourcePictures = resolve(process.env.LEGACY_PICTURES_DIR ?? "pictures");
const destination = resolve("backups", `legacy-${timestamp}`);

await mkdir(destination, { recursive: true });
await cp(sourceDatabase, resolve(destination, basename(sourceDatabase)), { force: false, errorOnExist: true });
await cp(sourcePictures, resolve(destination, "pictures"), { recursive: true, force: false, errorOnExist: true });
const database = await readFile(sourceDatabase);
const manifest = {
  createdAt: new Date().toISOString(),
  sourceDatabase,
  sourcePictures,
  databaseSha256: createHash("sha256").update(Buffer.from(database)).digest("hex"),
};
await writeFile(resolve(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`Legacy backup created: ${destination}`);
