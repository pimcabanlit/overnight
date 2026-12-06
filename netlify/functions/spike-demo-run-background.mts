// Demo snapshot only, never merged (approved by Pim on Dec 6). POST {"step": "collect" | "review"}:
// collects the ten real seed runs into this preview's demo workspace through the real AI Gateway, or reviews
// its open runs again (a failed call asked again, a cached one free). Hard cap: 8 credits a day on this
// preview's database branch. Background, so ten reviews fit; read the result with GET /api/spike/demo.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { collectDemo, gateway, reviewAgain } from "../lib/spike-demo.mts";

export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { step?: unknown } | null;
  const db = await getDb();
  const gw = gateway(db, Netlify.env);
  const out = body?.step === "collect" ? await collectDemo(db, gw) : body?.step === "review" ? await reviewAgain(db, gw) : { error: "step: collect or review" };
  console.log(`spike-demo: ${JSON.stringify(out).slice(0, 500)}`);
};

export const config: Config = { path: "/api/spike/demo/run", method: "POST", background: true };
