// POST /api/act: a person answers a flag, approves, archives or sends back a run, and the reviewer signs
// in or out (Phase 4, tasks 2 and 3). Writes rows and can start one capped send-back, so it is rate
// limited per IP (one of the two code-based rules Personal allows; data-dictionary.md, Limits). The logic
// is netlify/lib/act.mts.
import type { Config } from "@netlify/functions";
import { handleAct } from "../lib/act.mts";
import { agentRunnersFromEnv } from "../lib/agent-runners.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => handleAct(req, { db: getDb, env: Netlify.env, api: () => agentRunnersFromEnv(Netlify.env) });

export const config: Config = {
  path: "/api/act",
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 30 },
};
