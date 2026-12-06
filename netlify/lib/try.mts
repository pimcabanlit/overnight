// "Try your own diff" (build plan, Phase 6, task 2; docs/architecture.md, Try your own diff): a visitor
// pastes a unified diff, with the task and the agent's claim if they like, and gets the scanner, the
// summary and the audit live, through the same code a morning uses. The diff is untrusted text: it is
// sanitized and redacted first, capped (a bigger one is refused, never cut), shown to the models only as
// quoted data, and shown on the page only as React text. Inside the daily budget, the `ai` function's rate
// limit, a per-visitor and a whole-site daily cap; past any of them the rules still run, at no cost.
// Nothing is stored but the gateway calls ("what we sent") and the caches of summaries and audits.
import { createHash } from "node:crypto";
import { and, eq, inArray, sql, sum } from "drizzle-orm";
import { newVisitor, visitorOf } from "./actors.mts";
import type { Db } from "./db.mts";
import { parseDiff, prepareDiff, sanitize, redactSecrets } from "./diff.mts";
import type { Gateway } from "./gateway.mts";
import { TRY_CLAIM_MAX_CHARS, TRY_DIFF_MAX_BYTES, TRY_FILES_MAX, TRY_TASK_MAX_CHARS } from "./limits.mts";
import type { DiffFileView } from "./read.mts";
import { coverage } from "./review.mts";
import { scan } from "./scanner/index.mts";
import { gatewayCalls, usageCounters, type LineRef } from "./schema.mts";
import { summarize } from "./summarize.mts";
import { audit, type Audit, type Finding, type Mark } from "./audit.mts";
import { computeTier, type Tier, type TierReasons } from "./tiers.mts";

/** Where a try's gateway calls are recorded: the demo workspace, with no run. */
export const TRY_WORKSPACE = "demo";
export const DEFAULT_CAP_TRIES_PER_VISITOR_PER_DAY = 3;
export const DEFAULT_CAP_TRIES_PER_DAY = 50;
/** The request body: the diff at its cap, plus the task, the claim and JSON's escaping. */
export const TRY_BODY_MAX_BYTES = 40 * 1024;

export const TRY_MESSAGES: Record<string, string> = {
  bad_content_type: "Overnight expected JSON.",
  too_large: "That request is too large.",
  bad_json: "Overnight couldn't read that request.",
  no_diff: "Paste a diff to review.",
  diff_too_large: `That diff is over ${TRY_DIFF_MAX_BYTES / 1024} KB. Try your own diff reads at most ${TRY_DIFF_MAX_BYTES / 1024} KB, so paste a smaller one.`,
  not_a_diff: "That doesn't look like a unified diff. Paste the output of git diff, starting at a diff --git or --- line.",
  too_many_files: `That diff changes more than ${TRY_FILES_MAX} files. Paste a smaller one.`,
  bad_task: `The task is at most ${TRY_TASK_MAX_CHARS} characters.`,
  bad_claim: `What the agent says is at most ${TRY_CLAIM_MAX_CHARS} characters.`,
};

/** Why no model was asked, or the call didn't come back, said in plain words on the page. */
export type TryAiStopped = "off" | "budget" | "cap_visitor" | "cap_day" | "failed" | "nothing_to_send" | null;
export const TRY_AI_MESSAGES: Record<Exclude<TryAiStopped, null>, string> = {
  off: "The AI Gateway is off here, so only the rules ran.",
  budget: "Today's AI budget is spent, so only the rules ran. Try again tomorrow.",
  cap_visitor: "You've used today's tries with AI, so only the rules ran. Try again tomorrow.",
  cap_day: "Today's tries with AI are used up across the site, so only the rules ran. Try again tomorrow.",
  failed: "A model didn't answer in time or its answer didn't check out, so part of this review is missing. Nothing is shown as clean.",
  nothing_to_send: "Nothing in this diff may go to a model (only lock files), so only the rules ran.",
};

export type TryFlag = { ruleId: string; severity: string; file: string; lines: LineRef | null; reason: string };
export type TryResult = {
  diff: { hash: string; files: DiffFileView[]; filesNotSent: string[]; filesLeftOut: string[] };
  flags: TryFlag[];
  tier: Tier | null;
  reasons: TierReasons | null;
  summary: { status: string; sentences: { text: string; files: string[] }[]; untouched: string } | null;
  audit: { status: string; marks: Mark[] | null; mismatch: Finding | null; needsPerson: Audit["needsPerson"] } | null;
  models: { writer: string; auditor: string } | null;
  aiStopped: TryAiStopped;
  aiMessage: string | null;
  /** What this try's own calls cost; answers from the cache cost nothing. */
  credits: number;
  /** Tries with AI left today for this visitor. */
  triesLeft: number | null;
};

type Env = { get(name: string): string | undefined };
export type TryDeps = { db: () => Promise<Db>; env: Env; gateway: (db: Db) => Gateway | null; now?: Date };

const json = (status: number, body: unknown, setCookie?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      ...(setCookie ? { "set-cookie": setCookie } : {}),
    },
  });
const refuse = (status: number, code: string) => json(status, { error: code, message: TRY_MESSAGES[code] ?? "Overnight couldn't review that diff." });

function capOf(env: Env, name: string, fallback: number): number {
  const raw = env.get(name);
  const n = raw === undefined || raw === "" ? fallback : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** Counts one try against a cap, atomically; false once the day's count has reached it. */
async function claim(db: Db, key: string, cap: number, day: string): Promise<boolean> {
  if (cap <= 0) return false;
  const rows = await db
    .insert(usageCounters)
    .values({ key, day, count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.key, usageCounters.day], set: { count: sql`${usageCounters.count} + 1` }, setWhere: sql`${usageCounters.count} < ${cap}` })
    .returning({ count: usageCounters.count });
  return rows.length > 0;
}

/** One line of optional text from the body: cleaned of control characters, trimmed; null when it is too long or not a string. */
function optionalText(v: unknown, max: number): string | null | undefined {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v !== "string") return null;
  const t = sanitize(v).trim();
  return t.length > max ? null : t;
}

/**
 * Reviews a pasted diff: the rules always, then (inside every cap) the summary and the audit, then the tier.
 * Pure of the request: the route below checks the body first.
 */
export async function tryDiff(
  db: Db,
  gateway: Gateway | null,
  input: { diff: string; task: string; claim: string },
  caps: { allowAi: boolean; why: TryAiStopped },
): Promise<TryResult> {
  const prepared = prepareDiff(input.diff, { bytesReceived: Buffer.byteLength(input.diff), complete: true });
  const flags = scan(prepared.parsed);
  const diff = { hash: prepared.hash, text: prepared.text, files: prepared.files };
  let aiStopped: TryAiStopped = caps.allowAi ? null : caps.why;
  let summary: Awaited<ReturnType<typeof summarize>> = null;
  let audited: Awaited<ReturnType<typeof audit>> = null;
  let credits = 0;
  const sendable = prepared.files.some((f) => f.sentToModels && f.read);
  if (!aiStopped && !sendable) aiStopped = "nothing_to_send";
  if (!aiStopped && gateway) {
    // The task and the claim are redacted like the diff before they go anywhere.
    const task = redactSecrets(input.task);
    const claimText = redactSecrets(input.claim);
    // A try's summaries and audits are cached apart from the morning's: the summary cache is keyed by the
    // diff alone, so without this a visitor's task could be stored as (or overwrite) a real run's summary of
    // the same diff, or read one written with a team's private task. Same diff and task, same cached answer.
    const tryHash = `try:${createHash("sha256").update(`${prepared.hash}\n${task}`).digest("hex")}`;
    const common = { workspaceId: TRY_WORKSPACE, runId: null, diff: { ...diff, hash: tryHash }, retryUnavailable: true, purpose: "try" as const };
    // Watch this try's own calls, to say what they cost and why one wasn't made.
    const outcomes: { ok: boolean; outcome?: string; callId: string | null }[] = [];
    const watched: Gateway = {
      models: gateway.models,
      async call(req) {
        const r = await gateway.call(req);
        outcomes.push(r.ok ? { ok: true, callId: r.callId } : { ok: false, outcome: r.outcome, callId: r.callId });
        return r;
      },
    };
    summary = await summarize(db, watched, { ...common, task });
    audited = await audit(db, watched, { ...common, claim: claimText, summary });
    const ids = outcomes.map((o) => o.callId).filter((id): id is string => !!id);
    if (ids.length) {
      const [row] = await db.select({ credits: sum(gatewayCalls.credits) }).from(gatewayCalls).where(inArray(gatewayCalls.id, ids));
      credits = Number(row?.credits ?? 0);
    }
    if (!audited || audited.status !== "ok" || (summary && summary.status !== "ok")) aiStopped = outcomes.some((o) => o.outcome === "refused_budget") ? "budget" : "failed";
  } else if (!aiStopped) aiStopped = "off";

  const marks = (audited?.marks ?? null) as Mark[] | null;
  const tier = computeTier({
    runState: "done",
    flags: flags.map((f, i) => ({ id: `try-${i}`, ruleId: f.ruleId, severity: f.severity, file: f.file, lineStart: f.lineStart, lineEnd: f.lineEnd, side: f.side })),
    diff: coverage({ text: prepared.text, files: prepared.files, fullyRead: prepared.fullyRead }),
    audit: audited && { status: audited.status, marks, mismatch: audited.mismatch as Finding | null, needsPerson: audited.needsPerson as Audit["needsPerson"] },
  });
  const sent = new Map(prepared.files.map((f) => [f.path, f.sentToModels]));
  const cover = coverage({ text: prepared.text, files: prepared.files, fullyRead: prepared.fullyRead });
  return {
    diff: {
      hash: prepared.hash,
      files: parseDiff(prepared.text).map((f) => ({ path: f.path, oldPath: f.oldPath, status: f.status, sentToModels: sent.get(f.path) ?? false, hunks: f.hunks.map((h) => ({ lines: h.lines })) })),
      filesNotSent: prepared.files.filter((f) => !f.sentToModels).map((f) => f.path),
      filesLeftOut: cover.filesLeftOut,
    },
    flags: flags.map((f) => ({ ruleId: f.ruleId, severity: f.severity, file: f.file, lines: f.lineStart !== null && f.lineEnd !== null ? { file: f.file, start: f.lineStart, end: f.lineEnd, side: f.side } : null, reason: f.reason })),
    tier: tier?.tier ?? null,
    reasons: tier?.reasons ?? null,
    summary: summary && { status: summary.status, sentences: summary.sentences ?? [], untouched: summary.untouched ?? "" },
    audit: audited && { status: audited.status, marks, mismatch: audited.mismatch as Finding | null, needsPerson: audited.needsPerson as Audit["needsPerson"] },
    models: gateway && caps.allowAi ? { writer: gateway.models.writer.model, auditor: gateway.models.auditor.model } : null,
    aiStopped,
    aiMessage: aiStopped ? TRY_AI_MESSAGES[aiStopped] : null,
    credits,
    triesLeft: null,
  };
}

/**
 * POST /api/ai/try with { diff, task?, claim? }. The body is checked before anything else, and a refusal
 * writes nothing. The visitor cookie is set only when a try with AI was counted against it.
 */
export async function handleTry(req: Request, deps: TryDeps): Promise<Response> {
  const now = deps.now ?? new Date();
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return refuse(415, "bad_content_type");
  const text = await req.text();
  if (Buffer.byteLength(text) > TRY_BODY_MAX_BYTES) return refuse(413, "too_large");
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return refuse(400, "bad_json");
    body = parsed as Record<string, unknown>;
  } catch {
    return refuse(400, "bad_json");
  }
  if (typeof body.diff !== "string" || body.diff.trim() === "") return refuse(400, "no_diff");
  if (Buffer.byteLength(body.diff) > TRY_DIFF_MAX_BYTES) return refuse(413, "diff_too_large");
  const task = optionalText(body.task, TRY_TASK_MAX_CHARS);
  if (task === null || task === undefined) return refuse(400, "bad_task");
  const claimText = optionalText(body.claim, TRY_CLAIM_MAX_CHARS);
  if (claimText === null || claimText === undefined) return refuse(400, "bad_claim");
  const parsed = parseDiff(sanitize(body.diff));
  if (parsed.length === 0 || parsed.every((f) => f.hunks.length === 0 && f.status !== "deleted" && f.status !== "binary" && f.status !== "renamed")) return refuse(400, "not_a_diff");
  if (parsed.length > TRY_FILES_MAX) return refuse(413, "too_many_files");

  const db = await deps.db();
  const gateway = deps.gateway(db);
  const day = now.toISOString().slice(0, 10);
  const perVisitor = capOf(deps.env, "CAP_TRIES_PER_VISITOR_PER_DAY", DEFAULT_CAP_TRIES_PER_VISITOR_PER_DAY);
  const perDay = capOf(deps.env, "CAP_TRIES_PER_DAY", DEFAULT_CAP_TRIES_PER_DAY);
  let visitor = visitorOf(req);
  let setCookie: string | undefined;
  let caps: { allowAi: boolean; why: TryAiStopped } = { allowAi: false, why: "off" };
  if (gateway) {
    if (!visitor) {
      const fresh = newVisitor();
      visitor = fresh.id;
      setCookie = fresh.setCookie;
    }
    // The visitor's own cap first, then the site's, so one visitor can't use up everyone's day.
    if (!(await claim(db, `try:visitor:${visitor}`, perVisitor, day))) caps = { allowAi: false, why: "cap_visitor" };
    else if (!(await claim(db, "try:all", perDay, day))) caps = { allowAi: false, why: "cap_day" };
    else caps = { allowAi: true, why: null };
  }
  const result = await tryDiff(db, gateway, { diff: body.diff, task, claim: claimText }, caps);
  if (gateway && visitor) {
    const [row] = await db.select({ count: usageCounters.count }).from(usageCounters).where(and(eq(usageCounters.key, `try:visitor:${visitor}`), eq(usageCounters.day, day)));
    result.triesLeft = Math.max(0, perVisitor - (row?.count ?? 0));
  }
  return json(200, { result }, setCookie);
}
