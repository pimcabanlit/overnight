// Spike only, never merged: the measured AI Gateway call for prompts/note.md (CLAUDE.md, Pull requests
// and review), approved by Pim on Dec 6. POST /api/spike/note {"case": "1" | "3", "writer": "gemini" | "openai"}
// sends the exact message draftNote builds for the demo's first send-back on stand-in seed run 1 or 3
// through the real gateway module (budget, timeout, schema check and one retry, a gateway_calls row), with
// the note prompt as the app sends it. A hard cap of 3 credits a day on this preview's database branch.
// The two writer candidates and their prices are copied from Netlify's "Pricing for AI features" page
// (read Dec 6); in the app they come from OVERNIGHT_MODELS, never code.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { createGateway } from "../lib/gateway.mts";
import { NOTE_MAX_OUTPUT_TOKENS } from "../lib/limits.mts";
import type { ModelSetting } from "../lib/models.mts";
import { composeNote, parseNote, type NoteClass } from "../lib/note.mts";
import { prompt } from "../lib/prompts.mts";
import { createProviderClients } from "../lib/providers.mts";
import { gatewayCalls } from "../lib/schema.mts";
import { NOTE_INPUTS } from "../lib/spike-note-inputs.mts";
import { eq } from "drizzle-orm";

const CANDIDATES: Record<string, ModelSetting> = {
  gemini: { provider: "gemini", model: "gemini-3.8-flash", usdPerMTokIn: 0.75, usdPerMTokOut: 3.75 },
  openai: { provider: "openai", model: "gpt-6-luna", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
};
const SPIKE_CREDITS_PER_DAY = 3;

export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { case?: unknown; writer?: unknown } | null;
  const input = typeof body?.case === "string" ? NOTE_INPUTS[body.case] : undefined;
  const writer = typeof body?.writer === "string" ? CANDIDATES[body.writer] : undefined;
  if (!input || !writer) return Response.json({ error: "case 1 or 3, writer gemini or openai" }, { status: 400 });
  const auditor = writer.provider === "gemini" ? CANDIDATES.openai! : CANDIDATES.gemini!;
  const db = await getDb();
  // The provider's error, if any, for this spike's answer only (status, name and message; no prompt).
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
  const p = prompt("note");
  let raw = "";
  const started = Date.now();
  const result = await gateway.call({
    purpose: "note",
    role: "writer",
    workspaceId: "demo",
    runId: null,
    prompt: { version: p.version, system: p.system },
    user: input.user,
    maxOutputTokens: NOTE_MAX_OUTPUT_TOKENS,
    parse: (text) => {
      raw = text;
      return parseNote(text, input.classes.length);
    },
  });
  const ms = Date.now() - started;
  const call = result.callId ? (await db.select().from(gatewayCalls).where(eq(gatewayCalls.id, result.callId)))[0] : undefined;
  const classes = input.classes.map((c) => ({ ruleId: c.ruleId, severity: "person", flags: c.refs.map((r) => ({ file: r.file, lineStart: r.start, lineEnd: r.end, side: r.side })) })) as unknown as NoteClass[];
  return Response.json({
    model: writer.model,
    promptVersion: p.version,
    outcome: result.ok ? "ok" : result.outcome,
    inputTokens: call?.inputTokens ?? null,
    outputTokens: call?.outputTokens ?? null,
    credits: call?.credits ?? null,
    callMs: call?.ms ?? null,
    totalMs: ms,
    note: result.ok ? composeNote(result.value.opening, classes, result.value.items) : null,
    raw,
    error,
    gatewayEnv: { openai: Boolean(Netlify.env.get("OPENAI_BASE_URL")), gemini: Boolean(Netlify.env.get("GOOGLE_GEMINI_BASE_URL")), anthropic: Boolean(Netlify.env.get("ANTHROPIC_BASE_URL")) },
  });
};

export const config: Config = { path: "/api/spike/note", method: "POST" };
