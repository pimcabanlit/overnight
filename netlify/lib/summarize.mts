// The summary (build plan, Phase 3, task 1; docs/architecture.md, The AI Gateway calls): the writer
// model explains a diff in plain words, each sentence citing its files. Made once per diff hash, writer
// model and prompt version (the summaries table is the cache), so nothing is summarized twice.
import { and, eq } from "drizzle-orm";
import type { Db } from "./db.mts";
import { jsonObject, type Gateway } from "./gateway.mts";
import { SUMMARY_MAX_OUTPUT_TOKENS, SUMMARY_SENTENCE_MAX_CHARS } from "./limits.mts";
import { fill, modelView, quoteData } from "./model-input.mts";
import { prompt, type Prompt } from "./prompts.mts";
import { summaries, type DiffFile } from "./schema.mts";

export type SummarySentence = { text: string; files: string[] };
export type Summary = { sentences: SummarySentence[]; untouched: string };
export type SummaryRow = typeof summaries.$inferSelect;

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : null);

/**
 * Checks a writer's answer: 1 to 6 sentences, each with text and at least one file that was sent (files
 * the model invents are dropped, and a sentence left with none fails the check). Null when it doesn't fit.
 */
export function parseSummary(text: string, filesSent: readonly string[]): Summary | null {
  const o = jsonObject(text);
  if (!o || !Array.isArray(o.sentences) || o.sentences.length < 1 || o.sentences.length > 6) return null;
  const sent = new Set(filesSent);
  const sentences: SummarySentence[] = [];
  for (const s of o.sentences as unknown[]) {
    const t = clean((s as { text?: unknown })?.text);
    const files = (s as { files?: unknown })?.files;
    if (!t || !Array.isArray(files)) return null;
    const cited = [...new Set(files.filter((f): f is string => typeof f === "string" && sent.has(f)))];
    if (cited.length === 0) return null;
    sentences.push({ text: t.slice(0, SUMMARY_SENTENCE_MAX_CHARS), files: cited });
  }
  const untouched = o.untouched === undefined || o.untouched === null ? "" : clean(o.untouched);
  if (untouched === null) return null;
  return { sentences, untouched: untouched.slice(0, SUMMARY_SENTENCE_MAX_CHARS) };
}

export type SummarizeInput = {
  workspaceId: string;
  /** Null for a call not about one stored run (the self-check's eval set). */
  runId: string | null;
  diff: { hash: string; text: string; files: DiffFile[] };
  /** The task the agent was given (the session's prompt, already redacted and capped). */
  task: string;
  /** Re-ask when the cached summary is `unavailable` (the next collection does; a page view never does). */
  retryUnavailable?: boolean;
  /** "selfcheck" or "try" when the self-check or "Try your own diff" asks; the call is recorded under it. */
  purpose?: "selfcheck" | "try";
  /** A prompt to use instead of prompts/summary.md: the self-check scores a candidate with it. Cached by its version. */
  prompt?: Prompt;
};

/**
 * The summary of a diff: from the cache when there is one, otherwise one gateway call (retried once if
 * malformed). Returns null when there is nothing a model may read (no changes, or only excluded and lock
 * files) or the call wasn't made (the budget). An answer that fails its check twice is stored as
 * `unavailable`, never as an empty summary.
 */
export async function summarize(db: Db, gateway: Gateway, input: SummarizeInput): Promise<SummaryRow | null> {
  const p = input.prompt ?? prompt("summary");
  const model = gateway.models.writer.model;
  const key = and(eq(summaries.diffHash, input.diff.hash), eq(summaries.model, model), eq(summaries.promptVersion, p.version));
  const [cached] = await db.select().from(summaries).where(key);
  if (cached && (cached.status === "ok" || !input.retryUnavailable)) return cached;

  const view = modelView(input.diff.text, input.diff.files);
  if (view.filesSent.length === 0) return null;
  const user = fill(p.user, {
    task: quoteData(input.task) || "(none given)",
    files: view.files,
    left_out: view.filesLeftOut.map((f) => quoteData(JSON.stringify(f))).join("\n") || "(none)",
    diff: view.diff,
  });
  const result = await gateway.call({
    purpose: input.purpose ?? "summary",
    role: "writer",
    workspaceId: input.workspaceId,
    runId: input.runId,
    prompt: { version: p.version, system: p.system },
    user,
    about: { diffHash: input.diff.hash, filesSent: view.filesSent, filesLeftOut: view.filesLeftOut, filesNotSent: view.filesNotSent },
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
    parse: (text) => parseSummary(text, view.filesSent),
  });
  if (!result.ok && result.outcome !== "schema_failed") return null;
  const values = result.ok
    ? { status: "ok", sentences: result.value.sentences, untouched: result.value.untouched, callId: result.callId }
    : { status: "unavailable", sentences: null, untouched: null, callId: result.callId };
  const [row] = await db
    .insert(summaries)
    .values({ diffHash: input.diff.hash, model, promptVersion: p.version, ...values })
    .onConflictDoUpdate({ target: [summaries.diffHash, summaries.model, summaries.promptVersion], set: values })
    .returning();
  return row!;
}
