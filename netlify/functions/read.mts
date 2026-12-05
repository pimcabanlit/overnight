// The read routes: the morning and one run, read-only. docs/architecture.md, Pages and their paths;
// the logic is netlify/lib/read.mts.
import type { Config, Context } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleRead } from "../lib/read.mts";

export default async (req: Request, context: Context) => handleRead(req, context.params.id, getDb);

export const config: Config = { path: ["/api/morning", "/api/runs/:id"], method: "GET" };
