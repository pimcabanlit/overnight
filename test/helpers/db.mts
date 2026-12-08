// A real Postgres for tests: PGlite in memory, with every migration in netlify/database/migrations
// applied in order, exactly as Netlify applies them on deploy. No network, no credits.
//
// The demo snapshot (`*_demo_snapshot`, the real morning that ships to production) is left out unless asked
// for: most tests seed the demo workspace with their own scripted morning (helpers/seed-morning.mts).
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

export const DEMO_SNAPSHOT = /_demo_snapshot$/;
/** The demo's data migrations (its morning, and its recorded self-check), left out unless a test asks. */
export const DEMO_DATA = /_demo_(snapshot|selfcheck)$/;

export async function testDb(opts: { demoSnapshot?: boolean } = {}): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite();
  for (const m of await migrationFiles()) {
    if (!opts.demoSnapshot && DEMO_DATA.test(m.name)) continue;
    await client.exec(m.sql.replaceAll("--> statement-breakpoint", ""));
  }
  const db = drizzle({ client, schema }) as unknown as Db;
  return { db, client };
}
