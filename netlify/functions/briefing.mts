// GET /api/briefing: the morning briefing (Phase 6, task 5), read-only from the stored review. The logic
// is netlify/lib/briefing.mts.
import type { Config } from "@netlify/functions";
import { handleBriefing } from "../lib/briefing.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => handleBriefing(req, getDb);

export const config: Config = { path: "/api/briefing", method: "GET" };
