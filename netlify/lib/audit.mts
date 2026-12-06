// The audit (build plan, Phase 3, task 2; docs/architecture.md, The AI Gateway calls): the auditor
// model, from a different provider than the writer, checks the agent's own claim and the writer's
// summary against the diff, sentence by sentence: supported, unsupported, or unchecked (no diff can show
// it either way). Every supported or unsupported verdict, mismatch and "needs a person" points at lines
// that exist in the diff, or the answer is malformed: retried once, then stored as `unavailable` and
// shown as "audit unavailable", never as clean. Cached by diff hash, claim hash, summary, auditor
// model and prompt version. Nothing the audit says changes a flag.
import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./db.mts";
import { jsonObject, type Gateway } from "./gateway.mts";
import { AUDIT_MAX_OUTPUT_TOKENS, AUDIT_SENTENCES_MAX, LINES_PER_MARK_MAX, SUMMARY_SENTENCE_MAX_CHARS } from "./limits.mts";
import { fill, modelView, quoteData } from "./model-input.mts";
import type { ParsedFile } from "./diff.mts";
import { prompt, type Prompt } from "./prompts.mts";
import { audits, type DiffFile, type LineRef } from "./schema.mts";
import type { SummaryRow } from "./summarize.mts";

export type Source = "claim" | "summary";
export type Verdict = "supported" | "unsupported" | "unchecked";
export type Mark = { source: Source; sentence: string; verdict: Verdict; lines: LineRef[] };
export type Finding = { text: string; lines: LineRef[] };
export type Audit = { marks: Mark[]; mismatch: Finding | null; needsPerson: { reason: string; lines: LineRef[] } | null };
export type AuditRow = typeof audits.$inferSelect;

/**
 * Splits text into sentences: at line breaks (list items count as sentences) and after ".", "!" or "?"
 * followed by a space and a capital, digit, quote or bracket. At most AUDIT_SENTENCES_MAX; the rest stay
 * in the last one, so nothing is dropped.
 */
export function sentences(text: string): string[] {
  const parts = text
    .split(/\n+/)
    .flatMap((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").split(/(?<=[.!?])\s+(?=[A-Z0-9"'`(\[])/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (parts.length <= AUDIT_SENTENCES_MAX) return parts;
  return [...parts.slice(0, AUDIT_SENTENCES_MAX - 1), parts.slice(AUDIT_SENTENCES_MAX - 1).join(" ")];
}

/** Which line numbers each sent file has, on each side, in the diff the model was shown. */
export function lineIndex(parsed: ParsedFile[]): Map<string, { new: Set<number>; old: Set<number> }> {
  const index = new Map<string, { new: Set<number>; old: Set<number> }>();
  for (const f of parsed) {
    const sides = { new: new Set<number>(), old: new Set<number>() };
    for (const h of f.hunks) {
      for (const l of h.lines) {
        if (l.newNo !== null) sides.new.add(l.newNo);
        if (l.oldNo !== null) sides.old.add(l.oldNo);
      }
    }
    index.set(f.path, sides);
  }
  return index;
}

/** The cited lines that exist in the diff on their side, at most LINES_PER_MARK_MAX; the rest are dropped. */
function checkLines(value: unknown, index: ReturnType<typeof lineIndex>): LineRef[] {
  if (!Array.isArray(value)) return [];
  const out: LineRef[] = [];
  for (const v of value) {
    const { file, start, end, side } = (v ?? {}) as Record<string, unknown>;
    if (typeof file !== "string" || (side !== "new" && side !== "old")) continue;
    if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
    const s = start as number;
    const e = end as number;
    if (s < 1 || e < s || e - s > 2_000) continue;
    const present = index.get(file)?.[side];
    if (!present) continue;
    let any = false;
    for (let n = s; n <= e && !any; n++) any = present.has(n);
    if (!any) continue;
    out.push({ file, start: s, end: e, side });
    if (out.length === LINES_PER_MARK_MAX) break;
  }
  return out;
}

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, SUMMARY_SENTENCE_MAX_CHARS) : "");

/**
 * Checks an auditor's answer: exactly one mark per sentence, each with a verdict and at least one line
 * that exists in the diff; a mismatch or "needs a person", when given, with text and such lines. Null
 * (malformed) otherwise, so a mark can never lose its lines and still pass as an answer.
 */
export function parseAudit(answer: string, asked: { claim: string[]; summary: string[] }, index: ReturnType<typeof lineIndex>): Audit | null {
  const o = jsonObject(answer);
  if (!o || !Array.isArray(o.marks)) return null;
  const seen = new Map<string, Mark>();
  for (const m of o.marks as unknown[]) {
    const { source, n, verdict, lines } = (m ?? {}) as Record<string, unknown>;
    if (source !== "claim" && source !== "summary") return null;
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > asked[source].length) return null;
    if (verdict !== "supported" && verdict !== "unsupported" && verdict !== "unchecked") return null;
    const key = `${source}:${n}`;
    if (seen.has(key)) return null;
    // "unchecked" is a sentence no diff can show either way (what the agent ran, why, what was already
    // true, a lock file): it may point at no lines, and it never raises a tier.
    const checked = checkLines(lines, index);
    if (checked.length === 0 && verdict !== "unchecked") return null;
    seen.set(key, { source, sentence: asked[source][(n as number) - 1]!, verdict, lines: checked });
  }
  const marks: Mark[] = [];
  for (const source of ["claim", "summary"] as const) {
    for (let n = 1; n <= asked[source].length; n++) {
      const mark = seen.get(`${source}:${n}`);
      if (!mark) return null;
      marks.push(mark);
    }
  }
  const finding = (v: unknown, field: "text" | "reason") => {
    if (v === null || v === undefined) return { ok: true as const, value: null };
    const t = text((v as Record<string, unknown>)[field]);
    const lines = checkLines((v as Record<string, unknown>).lines, index);
    return t && lines.length ? { ok: true as const, value: { t, lines } } : { ok: false as const };
  };
  const mismatch = finding(o.mismatch, "text");
  const needs = finding(o.needs_person, "reason");
  if (!mismatch.ok || !needs.ok) return null;
  return {
    marks,
    mismatch: mismatch.value && { text: mismatch.value.t, lines: mismatch.value.lines },
    needsPerson: needs.value && { reason: needs.value.t, lines: needs.value.lines },
  };
}

export type AuditInput = {
  workspaceId: string;
  /** Null for a call not about one stored run (the self-check's eval set). */
  runId: string | null;
  diff: { hash: string; text: string; files: DiffFile[] };
  /** The agent's own summary (the session's `result`, already redacted and capped). */
  claim: string;
  /** The writer's summary, when there is one that is `ok`. */
  summary: SummaryRow | null;
  /** Re-ask when the cached audit is `unavailable` (the next collection does; a page view never does). */
  retryUnavailable?: boolean;
  /** "selfcheck" or "try" when the self-check or "Try your own diff" asks; the call is recorded under it. */
  purpose?: "selfcheck" | "try";
  /** A prompt to use instead of prompts/audit.md: the self-check scores a candidate with it. Cached by its version. */
  prompt?: Prompt;
};

export const claimHash = (claim: string) => createHash("sha256").update(claim).digest("hex");
const numbered = (source: Source, list: string[]) => list.map((s, i) => `${source}[${i + 1}] ${quoteData(s)}`).join("\n");

/**
 * The audit of a run's claim and summary: from the cache when there is one, otherwise one gateway call
 * (retried once if malformed). Null when there is nothing to check (no sentence, or no file a model may
 * read) or the call wasn't made (the budget, a timeout, an error): the run then says it will be audited
 * tomorrow, and its tier never counts that as clean.
 */
export async function audit(db: Db, gateway: Gateway, input: AuditInput): Promise<AuditRow | null> {
  const p = input.prompt ?? prompt("audit");
  const model = gateway.models.auditor.model;
  const summary = input.summary?.status === "ok" ? input.summary : null;
  const cHash = claimHash(input.claim);
  const key = and(
    eq(audits.diffHash, input.diff.hash),
    eq(audits.claimHash, cHash),
    summary ? eq(audits.summaryId, summary.id) : isNull(audits.summaryId),
    eq(audits.model, model),
    eq(audits.promptVersion, p.version),
  );
  const [cached] = await db.select().from(audits).where(key);
  if (cached && (cached.status === "ok" || !input.retryUnavailable)) return cached;

  const asked = { claim: sentences(input.claim), summary: (summary?.sentences ?? []).map((s) => s.text) };
  if (asked.claim.length + asked.summary.length === 0) return null;
  const view = modelView(input.diff.text, input.diff.files);
  if (view.filesSent.length === 0) return null;
  const index = lineIndex(view.parsed);
  const user = fill(p.user, {
    claim: numbered("claim", asked.claim) || "(the agent said nothing)",
    summary: numbered("summary", asked.summary) || "(no summary)",
    files: view.files,
    left_out: view.filesLeftOut.map((f) => quoteData(JSON.stringify(f))).join("\n") || "(none)",
    diff: view.diff,
  });
  const result = await gateway.call({
    purpose: input.purpose ?? "audit",
    role: "auditor",
    workspaceId: input.workspaceId,
    runId: input.runId,
    prompt: { version: p.version, system: p.system },
    user,
    about: { diffHash: input.diff.hash, filesSent: view.filesSent, filesLeftOut: view.filesLeftOut, filesNotSent: view.filesNotSent },
    maxOutputTokens: AUDIT_MAX_OUTPUT_TOKENS,
    parse: (answer) => parseAudit(answer, asked, index),
  });
  if (!result.ok && result.outcome !== "schema_failed") return null;
  const values = result.ok
    ? { status: "ok", marks: result.value.marks, mismatch: result.value.mismatch, needsPerson: result.value.needsPerson, callId: result.callId }
    : { status: "unavailable", marks: null, mismatch: null, needsPerson: null, callId: result.callId };
  if (cached) {
    const [row] = await db.update(audits).set(values).where(eq(audits.id, cached.id)).returning();
    return row!;
  }
  const [row] = await db
    .insert(audits)
    .values({ diffHash: input.diff.hash, claimHash: cHash, summaryId: summary?.id ?? null, model, promptVersion: p.version, ...values })
    .returning();
  return row!;
}
