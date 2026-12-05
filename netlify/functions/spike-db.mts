// Spike 2 (throwaway): how long does one cold query take, and what does a wake cost? Never cached,
// so each call reaches the database. Timing is logged and returned.
import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

const db = getDatabase();

export default async (req: Request, context: Context) => {
  const started = Date.now();
  const [row] = await db.sql<{ now: string; runs: number }>`
    SELECT now() AS now, (SELECT count(*)::int FROM spike_wake) AS runs`;
  await db.sql`INSERT INTO spike_wake (deploy_context) VALUES (${context.deploy.context})`;
  const ms = Date.now() - started;
  console.log(`spike-db query ms=${ms} runs=${row.runs}`);
  return Response.json({ ms, dbNow: row.now, earlierCalls: row.runs }, { headers: { "Cache-Control": "no-store" } });
};

export const config: Config = { path: "/api/spike/db", method: "GET" };
