// Background (15 minutes): one self-check, started only by the scheduled function with the internal key.
// Every call goes through the gateway module, inside the day's budget and SELFCHECK_CREDITS_MAX.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { gatewayFromEnv } from "../lib/gateway.mts";
import { handleSelfCheckBackground } from "../lib/selfcheck.mts";

export default async (req: Request) => {
  const outcome = await handleSelfCheckBackground(req, { env: Netlify.env, db: getDb, gateway: (db) => gatewayFromEnv(Netlify.env, db) });
  console.log(`selfcheck-background: ${outcome}`);
};

export const config: Config = { path: "/api/selfcheck/run", method: "POST", background: true };
