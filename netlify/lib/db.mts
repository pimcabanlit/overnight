// The database client: Drizzle on Netlify Database (drizzle-orm/netlify-db, connection configured by
// Netlify). Library code takes a `Db` as an argument so tests can pass one backed by PGlite.
import type { PgAsyncDatabase } from "drizzle-orm/pg-core/async/db";
import * as schema from "./schema.mts";

// Any Drizzle Postgres database over this schema: Netlify's in production, PGlite in tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgAsyncDatabase<any, typeof schema, any>;

let cached: Db | undefined;

/** The app's database. Imported lazily so tests never load the Netlify adapter. */
export async function getDb(): Promise<Db> {
  if (!cached) {
    const { drizzle } = await import("drizzle-orm/netlify-db");
    cached = drizzle({ schema }) as unknown as Db;
  }
  return cached;
}

export { schema };
