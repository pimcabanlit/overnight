// A real Postgres for tests: PGlite in memory, with every migration in netlify/database/migrations
// applied in order, exactly as Netlify applies them on deploy. No network, no credits.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../netlify/lib/schema.mts";
import type { Db } from "../../netlify/lib/db.mts";

export const MIGRATIONS = join(import.meta.dirname, "../../netlify/database/migrations");

export async function migrationFiles(): Promise<{ name: string; sql: string }[]> {
  const names = (await readdir(MIGRATIONS)).sort();
  const out = [];
  for (const name of names) {
    const path = join(MIGRATIONS, name);
    const file = (await stat(path)).isDirectory() ? join(path, "migration.sql") : path;
    if (!file.endsWith(".sql")) continue;
    out.push({ name: name.replace(/\.sql$/, ""), sql: await readFile(file, "utf8") });
  }
  return out;
}

export async function testDb(): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite();
  for (const m of await migrationFiles()) {
    await client.exec(m.sql.replaceAll("--> statement-breakpoint", ""));
  }
  const db = drizzle({ client, schema }) as unknown as Db;
  return { db, client };
}
