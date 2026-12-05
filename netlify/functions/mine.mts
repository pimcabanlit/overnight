// GET /api/mine: the acting person's own answers on a run, never cached (Phase 4, task 2). Read-only;
// the logic is netlify/lib/act.mts.
import type { Config } from "@netlify/functions";
import { handleMine } from "../lib/act.mts";
import { getDb } from "../lib/db.mts";

export default async (req: Request) => handleMine(req, getDb);

export const config: Config = { path: "/api/mine", method: "GET" };
