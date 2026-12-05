// Scheduled, daily at 00:00 UTC (8:00 AM Manila). Runs only on the published deploy; on a Deploy
// Preview use "Run now". docs/architecture.md, How one morning flows, step 1.
import type { Config } from "@netlify/functions";
import { handleScheduled } from "../lib/collect-handlers.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => {
  const outcome = await handleScheduled(req, { env: Netlify.env, db: getDb });
  console.log(`collect: ${outcome}`);
};

export const config: Config = { schedule: "0 0 * * *" };
