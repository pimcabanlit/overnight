// POST /mcp: Overnight's MCP endpoint for agents (Phase 6, task 3; docs/architecture.md, The MCP endpoint).
// Read-only and public like the pages, so no secret and no sign-in; it calls no model and starts nothing,
// so it spends nothing and carries no rate-limit rule (Personal's two are on `ai` and `act`, the two
// functions that spend). The logic is netlify/lib/mcp.mts.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { handleMcp } from "../lib/mcp.mts";

export default async (req: Request) => handleMcp(req, { db: getDb });

export const config: Config = { path: "/mcp" };
