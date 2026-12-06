// Scheduled, daily at 00:30 UTC (8:30 AM Manila), after the morning's collection: the self-check (build
// plan, Phase 6, task 1). Off unless SELFCHECK_ON is "true"; with the same models and prompts as the last
// complete score it does nothing. Runs only on the published deploy; on a Deploy Preview use "Run now".
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleSelfCheckScheduled } from "../lib/selfcheck.mts";

export default async (req: Request) => {
  const outcome = await handleSelfCheckScheduled(req, { env: Netlify.env, db: getDb });
  console.log(`selfcheck: ${outcome}`);
};

export const config: Config = { schedule: "30 0 * * *" };
