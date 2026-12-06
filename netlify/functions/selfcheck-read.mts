// GET /api/selfcheck: the self-check's eval set and its latest scores (Phase 6, task 1). Read-only and the
// same for everyone, cached on the CDN. The logic is netlify/lib/selfcheck.mts.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleSelfCheckRead } from "../lib/selfcheck.mts";

export default async (req: Request) => handleSelfCheckRead(req, { env: Netlify.env, db: getDb });

export const config: Config = { path: "/api/selfcheck", method: "GET" };
