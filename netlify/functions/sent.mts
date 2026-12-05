// "What we sent": a read-only GET of a run's AI Gateway calls and review stamp, or the morning's calls.
// docs/architecture.md, Pages and their paths; the logic is netlify/lib/sent.mts.
import type { Config, Context } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleSent } from "../lib/sent.mts";

export default async (req: Request, context: Context) => handleSent(req, context.params.id, getDb);

export const config: Config = { path: ["/api/runs/:id/sent", "/api/sent"], method: "GET" };
