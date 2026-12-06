// GET /api/trends: the trends everyone sees, cached (Phase 5, task 1). Read-only; the logic is
// netlify/lib/trends.mts. A demo visitor's own rows come from /api/mine/trends, never cached.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleTrends } from "../lib/trends.mts";

export default async (req: Request) => handleTrends(req, getDb);

export const config: Config = { path: "/api/trends", method: "GET" };
