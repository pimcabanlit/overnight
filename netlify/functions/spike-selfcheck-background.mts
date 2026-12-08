// Spike only, never merged (Pim, Dec 8, up to 6 credits): records the self-check's two scores for the demo.
// POST /api/spike/selfcheck/run scores the eval set with today's prompts (summary-1, audit-3), then with
// the real older audit-1, which struck honest claims, as the "worse" change. Models are fixed here as the
// app's own pair (gpt-6-luna writing, claude-haiku-5-5 auditing; prices from spike 4), so no environment
// variable changes. Hard caps: 6 credits a day on this preview's database branch, 3 a score; a combination
// already scored is never scored again, so a repeated call spends nothing.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { createGateway } from "../lib/gateway.mts";
import { parsePrompt } from "../lib/prompts.mts";
import { createProviderClients } from "../lib/providers.mts";
import { runSelfCheck } from "../lib/selfcheck.mts";
import { AUDIT_1 } from "../lib/spike-audit-1.generated.mts";

export default async () => {
  const db = await getDb();
  const gateway = createGateway({
    db,
    models: {
      writer: { provider: "openai", model: "gpt-6-luna", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
      auditor: { provider: "anthropic", model: "claude-haiku-5-5", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
    },
    creditsPerDay: 6,
    clients: createProviderClients(),
  });
  const baseline = await runSelfCheck(db, gateway, { creditsMax: 3 });
  console.log(`spike selfcheck baseline: ${JSON.stringify(baseline)}`);
  const worse = await runSelfCheck(db, gateway, { creditsMax: 3, prompts: { audit: parsePrompt(AUDIT_1) } });
  console.log(`spike selfcheck worse: ${JSON.stringify(worse)}`);
};

export const config: Config = { path: "/api/spike/selfcheck/run", method: "POST", background: true };
