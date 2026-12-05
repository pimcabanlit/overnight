// POST /api/act: a person answers a flag (Phase 4, task 2). Writes rows, so it is rate limited per IP
// (one of the two code-based rules Personal allows; data-dictionary.md, Limits). The logic is
// netlify/lib/act.mts.
import type { Config } from "@netlify/functions";
import { handleAct } from "../lib/act.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => handleAct(req, getDb);

export const config: Config = {
  path: "/api/act",
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 30 },
};
