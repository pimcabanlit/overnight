// GET /api/mine: the acting person's own answers, decisions and send-backs, never cached (Phase 4, tasks
// 2 and 3); GET /api/mine/trends: the demo trends with this visitor's own rows (Phase 5, task 1).
// Read-only; the logic is netlify/lib/act.mts and netlify/lib/trends.mts.
import type { Config } from "@netlify/functions";
import { handleMine } from "../lib/act.mts";
import { getDb } from "../lib/db.mts";
import { handleMyTrends } from "../lib/trends.mts";

export default async (req: Request) =>
  new URL(req.url).pathname === "/api/mine/trends" ? handleMyTrends(req, getDb) : handleMine(req, { db: getDb, env: Netlify.env });

export const config: Config = { path: ["/api/mine", "/api/mine/trends"], method: "GET" };
