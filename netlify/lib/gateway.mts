// The gateway module (docs/architecture.md, The AI Gateway calls; Caps and the cost guard): every AI
// Gateway call goes through here. It picks the model from settings, checks the day's credit budget
// before the call (a call that could pass the cap is not made), times the call out at MODEL_TIMEOUT_MS,
// checks the answer against its schema and retries a malformed one once, and writes one gateway_calls
// row per attempt ("what we sent") in the same transaction as the day's budget. Nothing a model returns
// is trusted: `parse` decides what is kept.
import { eq, sql } from "drizzle-orm";
import type { Db } from "./db.mts";
import { MODEL_TIMEOUT_MS } from "./limits.mts";
import { creditsFor, maxCreditsFor, ModelsError, parseModels, type Models, type Role } from "./models.mts";
import { createProviderClients, type ProviderClients } from "./providers.mts";
import { budgetDays, gatewayCalls } from "./schema.mts";

export type Purpose = "summary" | "audit" | "note" | "selfcheck" | "try" | "briefing";
export type Outcome = "ok" | "schema_failed" | "timeout" | "error" | "refused_budget";

/** What a call sent, as stored in gateway_calls.sent: the prompt's version and the exact data message. */
export type Sent = {
  promptVersion: string;
  /** The user message exactly as the model received it: the data blocks, already redacted and capped. */
  user?: string;
  /** Set when the call was not made because the day's budget is spent. */
  refused?: true;
  /** The diff it was about, and its files: sent, left out for size, and not sent (excluded or lock files). */
  diffHash?: string;
  filesSent?: string[];
  filesLeftOut?: string[];
  filesNotSent?: string[];
};

export type CallRequest<T> = {
  purpose: Purpose;
  role: Role;
  workspaceId: string;
  runId: string | null;
  prompt: { version: string; system: string };
  user: string;
  /** Recorded with the call (what the user message was built from), never sent. */
  about?: Omit<Sent, "promptVersion" | "user" | "refused">;
  maxOutputTokens: number;
  /** Turns the model's text into a checked value, or null when it doesn't fit the schema. */
  parse: (text: string) => T | null;
};
export type CallResult<T> = { ok: true; value: T; callId: string } | { ok: false; outcome: Exclude<Outcome, "ok">; callId: string | null };

export type Gateway = {
  readonly models: Models;
  call<T>(req: CallRequest<T>): Promise<CallResult<T>>;
};

export type GatewayDeps = {
  db: Db;
  models: Models;
  /** The day's cap in credits; must be above 0. */
  creditsPerDay: number;
  clients: ProviderClients;
  now?: () => Date;
  timeoutMs?: number;
};

type Env = { get(name: string): string | undefined };

/**
 * The gateway for a function, from its environment: null (no call is ever made) unless
 * GATEWAY_CREDITS_PER_DAY is a positive number and OVERNIGHT_MODELS is valid. A bad setting is logged by
 * its code, never its value.
 */
export function gatewayFromEnv(env: Env, db: Db, clients: ProviderClients = createProviderClients(), opts: { timeoutMs?: number } = {}): Gateway | null {
  const cap = Number(env.get("GATEWAY_CREDITS_PER_DAY") ?? "");
  if (!Number.isFinite(cap) || cap <= 0) return null;
  let models: Models;
  try {
    models = parseModels(env.get("OVERNIGHT_MODELS"));
  } catch (error) {
    console.error(`gateway off: ${error instanceof ModelsError ? error.code : "models"}`);
    return null;
  }
  return createGateway({ db, models, creditsPerDay: cap, clients, timeoutMs: opts.timeoutMs });
}

export function createGateway(deps: GatewayDeps): Gateway {
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? MODEL_TIMEOUT_MS;
  if (!(deps.creditsPerDay > 0)) throw new Error("creditsPerDay must be above 0");

  /** Reserves the call's most possible cost on today's budget, atomically; false when it would pass the cap. */
  async function reserve(day: string, credits: number): Promise<boolean> {
    if (credits > deps.creditsPerDay) return false;
    const amount = credits.toFixed(4);
    const rows = await deps.db
      .insert(budgetDays)
      .values({ day, credits: amount })
      .onConflictDoUpdate({
        target: budgetDays.day,
        set: { credits: sql`${budgetDays.credits} + ${amount}::numeric` },
        setWhere: sql`${budgetDays.credits} + ${amount}::numeric <= ${deps.creditsPerDay.toFixed(4)}::numeric`,
      })
      .returning({ day: budgetDays.day });
    return rows.length > 0;
  }

  async function attempt<T>(req: CallRequest<T>): Promise<{ outcome: Outcome; value: T | null; callId: string }> {
    const model = deps.models[req.role];
    const day = now().toISOString().slice(0, 10);
    const sent: Sent = { promptVersion: req.prompt.version, ...req.about };
    const row = { workspaceId: req.workspaceId, runId: req.runId, purpose: req.purpose, provider: model.provider, model: model.model, promptVersion: req.prompt.version };

    const reserved = maxCreditsFor(model, req.prompt.system.length + req.user.length, req.maxOutputTokens);
    if (!(await reserve(day, reserved))) {
      const [refused] = await deps.db.insert(gatewayCalls).values({ ...row, sent: { ...sent, refused: true }, outcome: "refused_budget" }).returning({ id: gatewayCalls.id });
      return { outcome: "refused_budget", value: null, callId: refused!.id };
    }

    const started = Date.now();
    const signal = AbortSignal.timeout(timeoutMs);
    let outcome: Outcome;
    let value: T | null = null;
    let usage: { inputTokens: number; outputTokens: number } | null = null;
    try {
      const res = await deps.clients[model.provider]({ model: model.model, system: req.prompt.system, user: req.user, maxOutputTokens: req.maxOutputTokens, signal });
      usage = { inputTokens: res.inputTokens, outputTokens: res.outputTokens };
      value = safeParse(req.parse, res.text);
      outcome = value === null ? "schema_failed" : "ok";
    } catch (error) {
      outcome = signal.aborted ? "timeout" : "error";
      // Logs carry the purpose, the provider and a status, never the prompt, the diff or the answer.
      const status = (error as { status?: unknown })?.status;
      console.error(`gateway ${req.purpose} ${model.provider} ${outcome}${typeof status === "number" ? ` ${status}` : ""}`);
    }
    const ms = Date.now() - started;
    // With usage, the call costs what its tokens cost and the rest of the reservation goes back. Without it
    // (a timeout or an error), the reservation stays on the day: the provider may have billed it.
    const credits = usage ? creditsFor(model, usage.inputTokens, usage.outputTokens) : null;
    const callId = await deps.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(gatewayCalls)
        .values({
          ...row,
          sent: { ...sent, user: req.user },
          inputTokens: usage?.inputTokens ?? null,
          outputTokens: usage?.outputTokens ?? null,
          credits: credits === null ? null : credits.toFixed(4),
          ms,
          outcome,
        })
        .returning({ id: gatewayCalls.id });
      if (credits !== null) {
        await tx
          .update(budgetDays)
          .set({ credits: sql`${budgetDays.credits} + ${(credits - reserved).toFixed(4)}::numeric` })
          .where(eq(budgetDays.day, day));
      }
      return inserted!.id;
    });
    return { outcome, value, callId };
  }

  return {
    models: deps.models,
    async call<T>(req: CallRequest<T>): Promise<CallResult<T>> {
      let last = await attempt(req);
      // A malformed answer is retried once (architecture.md); nothing else is retried here.
      if (last.outcome === "schema_failed") last = await attempt(req);
      if (last.outcome === "ok") return { ok: true, value: last.value as T, callId: last.callId };
      return { ok: false, outcome: last.outcome, callId: last.callId };
    },
  };
}

function safeParse<T>(parse: (text: string) => T | null, text: string): T | null {
  try {
    return parse(text);
  } catch {
    // A parser that throws on hostile text counts as a malformed answer, which is retried once.
    return null;
  }
}

/** The JSON object in a model's answer: the whole text, or the inside of one ```json fence. Null otherwise. */
export function jsonObject(text: string): Record<string, unknown> | null {
  const t = text.trim();
  const fenced = t.match(/^```(?:json)?\s*\n([\s\S]*?)\n?```$/);
  try {
    const v = JSON.parse(fenced ? fenced[1]! : t) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
