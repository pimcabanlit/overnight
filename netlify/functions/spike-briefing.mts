// Spike only, never merged: the measured AI Gateway call for prompts/briefing.md (CLAUDE.md, Pull requests
// and review), approved by Pim on Dec 6. POST /api/spike/briefing {"writer": "gemini" | "openai"} sends the
// exact <night> message writeBigPicture builds for the demo morning through the real gateway module
// (budget, timeout, schema check and one retry, a gateway_calls row), with the briefing prompt as the app
// sends it. A hard cap of 2 credits a day on this preview's database branch. The two writer candidates and
// their prices are copied from spike PR 21 (Netlify's "Pricing for AI features" page, read Dec 6); in the
// app they come from OVERNIGHT_MODELS, never code.
import type { Config } from "@netlify/functions";
import { desc, eq } from "drizzle-orm";
import { BIG_PICTURE_MAX_OUTPUT_TOKENS, parseBigPicture } from "../lib/briefing.mts";
import { getDb } from "../lib/db.mts";
import { createGateway } from "../lib/gateway.mts";
import type { ModelSetting } from "../lib/models.mts";
import { fill } from "../lib/model-input.mts";
import { prompt } from "../lib/prompts.mts";
import { createProviderClients } from "../lib/providers.mts";
import { gatewayCalls } from "../lib/schema.mts";
import { NIGHT_INPUT } from "../lib/spike-briefing-input.mts";

const CANDIDATES: Record<string, ModelSetting> = {
  gemini: { provider: "gemini", model: "gemini-3.8-flash", usdPerMTokIn: 0.75, usdPerMTokOut: 3.75 },
  openai: { provider: "openai", model: "gpt-6-luna", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
};
const SPIKE_CREDITS_PER_DAY = 2;

export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { writer?: unknown } | null;
  const writer = typeof body?.writer === "string" ? CANDIDATES[body.writer] : undefined;
  if (!writer) return Response.json({ error: "writer gemini or openai" }, { status: 400 });
  const auditor = writer.provider === "gemini" ? CANDIDATES.openai! : CANDIDATES.gemini!;
  const db = await getDb();
  let error: { status: unknown; name: string; message: string } | null = null;
  const real = createProviderClients();
  const clients = Object.fromEntries(
    Object.entries(real).map(([k, complete]) => [k, async (r: Parameters<typeof complete>[0]) => {
      try {
        return await complete(r);
      } catch (e) {
        error = { status: (e as { status?: unknown }).status ?? null, name: (e as Error).name, message: String((e as Error).message).slice(0, 500) };
        throw e;
      }
    }]),
  ) as typeof real;
  const gateway = createGateway({ db, models: { writer, auditor }, creditsPerDay: SPIKE_CREDITS_PER_DAY, clients });
  const p = prompt("briefing");
  const raws: string[] = [];
  const started = Date.now();
  const result = await gateway.call({
    purpose: "briefing",
    role: "writer",
    workspaceId: "demo",
    runId: null,
    prompt: { version: p.version, system: p.system },
    user: fill(p.user, { night: NIGHT_INPUT.replace(/^<night>\n|\n<\/night>$/g, "") }),
    maxOutputTokens: BIG_PICTURE_MAX_OUTPUT_TOKENS,
    parse: (text) => {
      raws.push(text);
      return parseBigPicture(text);
    },
  });
  const totalMs = Date.now() - started;
  const calls = await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "briefing")).orderBy(desc(gatewayCalls.createdAt)).limit(raws.length || 1);
  return Response.json({
    model: writer.model,
    promptVersion: p.version,
    outcome: result.ok ? "ok" : result.outcome,
    sentence: result.ok ? result.value : null,
    attempts: calls.map((c) => ({ outcome: c.outcome, inputTokens: c.inputTokens, outputTokens: c.outputTokens, credits: c.credits, ms: c.ms })),
    totalMs,
    raws,
    error,
  });
};

export const config: Config = { path: "/api/spike/briefing", method: "POST" };
