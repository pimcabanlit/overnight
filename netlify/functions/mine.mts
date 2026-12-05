// GET /api/mine: the acting person's own answers, decisions and send-backs, never cached (Phase 4, tasks
// 2 and 3). Read-only; the logic is netlify/lib/act.mts.
import type { Config } from "@netlify/functions";
import { handleMine } from "../lib/act.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => handleMine(req, { db: getDb, env: Netlify.env });

export const config: Config = { path: "/api/mine", method: "GET" };
