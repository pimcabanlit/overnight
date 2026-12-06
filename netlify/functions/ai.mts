// The two routes a visitor can make spend on AI Gateway, in one function so they share its rate limit
// (Personal allows two code-based rules per project; data-dictionary.md, Limits): POST /api/ai/note, the
// drafted send-back note (Phase 4, task 3; netlify/lib/ai.mts), and POST /api/ai/try, "Try your own
// diff" (Phase 6, task 2; netlify/lib/try.mts). Every call is inside the day's credit budget.
import type { Config } from "@netlify/functions";
import { handleNote } from "../lib/ai.mts";
import { getDb } from "../lib/db.mts";
import { gatewayFromEnv } from "../lib/gateway.mts";
import { TRY_MODEL_TIMEOUT_MS } from "../lib/limits.mts";
import { handleTry } from "../lib/try.mts";

export default async (req: Request) => {
  if (new URL(req.url).pathname === "/api/ai/try") {
    // Shorter timeouts, so the summary and the audit, each retried once, fit a synchronous function's 60 seconds.
    return handleTry(req, { db: getDb, env: Netlify.env, gateway: (db) => gatewayFromEnv(Netlify.env, db, undefined, { timeoutMs: TRY_MODEL_TIMEOUT_MS }) });
  }
  return handleNote(req, { db: getDb, env: Netlify.env, gateway: (db) => gatewayFromEnv(Netlify.env, db) });
};

export const config: Config = {
  path: ["/api/ai/note", "/api/ai/try"],
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 10 },
};
