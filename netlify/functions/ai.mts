// POST /api/ai/note: the drafted send-back note (Phase 4, task 3). It can call AI Gateway, so it is rate
// limited per IP (the second of the two code-based rules Personal allows; data-dictionary.md, Limits) and
// every call is inside the day's credit budget. The logic is netlify/lib/ai.mts.
import type { Config } from "@netlify/functions";
import { handleNote } from "../lib/ai.mts";
import { getDb } from "../lib/db.mts";
import { gatewayFromEnv } from "../lib/gateway.mts";

export default async (req: Request) => handleNote(req, { db: getDb, env: Netlify.env, gateway: (db) => gatewayFromEnv(Netlify.env, db) });

export const config: Config = {
  path: "/api/ai/note",
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 10 },
};
