// Background (15 minutes): one collection, started only by the scheduled function with the internal
// key. docs/architecture.md, How one morning flows, steps 2 to 8.
import type { Config } from "@netlify/functions";
import { agentRunnersFromEnv } from "../lib/agent-runners.mts";
import { handleBackground } from "../lib/collect-handlers.mts";
import { getDb } from "../lib/db.mts";
import { gatewayFromEnv } from "../lib/gateway.mts";

export default async (req: Request) => {
  const outcome = await handleBackground(req, {
    env: Netlify.env,
    db: getDb,
    api: () => agentRunnersFromEnv(Netlify.env),
    gateway: (db) => gatewayFromEnv(Netlify.env, db),
    // Each watched site's rules file, read from its stored production URL (netlify/lib/team-rules.mts).
    rulesFetch: fetch,
    // The morning briefing to the one configured address, through Resend (netlify/lib/email.mts); off unless BRIEFING_EMAIL_ON.
    emailFetch: fetch,
  });
  console.log(`collect-background: ${typeof outcome === "string" ? outcome : outcome.state}`);
};

export const config: Config = { path: "/api/collect/run", method: "POST", background: true };
