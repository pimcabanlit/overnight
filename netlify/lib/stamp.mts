// Honest coverage (build plan, Phase 3, task 4; concept.md, Principles 4): every run keeps a stamp of
// what its last review read and sent: the session, the diff hash, the rules version, the models, the
// files read, left out and never sent, what the gateway calls cost, and what these checks can't see.
// Written by the review step on the run (`runs.review_stamp`); the "what we sent" panel shows it.
import type { DiffFile } from "./schema.mts";

export type ReviewStamp = {
  reviewedAt: string;
  session: { id: string; netlifySessionId: string; n: number } | null;
  diffHash: string | null;
  rulesVersion: string | null;
  /** True only when the collector stored the whole diff and the models were shown every file they may read. */
  fullyRead: boolean;
  /** Read by the rules and the models; the files in filesNotSent are read by the rules only. */
  filesRead: string[];
  filesLeftOut: string[];
  /** Excluded paths and lock files: scanned by the rules, never sent to a model. */
  filesNotSent: string[];
  writer: { provider: string; model: string } | null;
  auditor: { provider: string; model: string } | null;
  summary: { status: string; promptVersion: string; callId: string | null } | null;
  audit: { status: string; promptVersion: string; callId: string | null } | null;
  /** Credits of the gateway calls made for this run (a summary or audit reused from the cache costs nothing). */
  credits: number;
  /**
   * Why this review asked no model (Phase 5, task 3): `budget` when today's AI budget refused a call,
   * `off` when the AI Gateway isn't set up, null when the models were asked or weren't needed. Missing on
   * stamps written before it.
   */
  aiStopped?: AiStopped;
  /** What these checks can't see, in plain words. */
  notChecked: string[];
};

export type AiStopped = "budget" | "off" | null;

/** What a run's stamp says when the claim wasn't audited, by why. */
export const NOT_AUDITED: Record<"budget" | "off" | "other", string> = {
  budget: "The claim: not audited, because today's AI budget is spent. The next collection tries again.",
  off: "The claim: not audited, because the AI Gateway is off here.",
  other: "The claim: not audited yet (the call didn't go through). The next collection tries again.",
};

export const ALWAYS_NOT_CHECKED = [
  "Behaviour at run time: Overnight reads the diff, it never runs the code.",
  "How the preview looks: open the preview to see it.",
] as const;

export function buildStamp(input: {
  now: Date;
  session: ReviewStamp["session"];
  diff: { hash: string; files: DiffFile[] } | null;
  rulesVersion: string | null;
  coverage: { fullyRead: boolean; filesLeftOut: string[] } | null;
  writer: { provider: string; model: string } | null;
  auditor: { provider: string; model: string } | null;
  summary: { status: string; promptVersion: string; callId: string | null } | null;
  audit: { status: string; promptVersion: string; callId: string | null } | null;
  credits: number;
  aiStopped?: AiStopped;
}): ReviewStamp {
  const files = input.diff?.files ?? [];
  const leftOut = input.coverage?.filesLeftOut ?? [];
  const notSent = files.filter((f) => !f.sentToModels).map((f) => f.path);
  const notChecked: string[] = [...ALWAYS_NOT_CHECKED];
  if (leftOut.length) notChecked.push(`Files over the size cap, not read by the models: ${leftOut.join(", ")}.`);
  if (notSent.length) notChecked.push(`Excluded paths and lock files, scanned by the rules but never sent to a model: ${notSent.join(", ")}.`);
  if (input.diff && !input.audit) notChecked.push(NOT_AUDITED[input.aiStopped ?? "other"]);
  if (input.audit && input.audit.status !== "ok") notChecked.push("The claim: the audit's answer didn't check out (audit unavailable).");
  return {
    reviewedAt: input.now.toISOString(),
    session: input.session,
    diffHash: input.diff?.hash ?? null,
    rulesVersion: input.rulesVersion,
    fullyRead: input.coverage?.fullyRead ?? false,
    filesRead: files.filter((f) => f.read && f.sentToModels && !leftOut.includes(f.path)).map((f) => f.path),
    filesLeftOut: leftOut,
    filesNotSent: notSent,
    writer: input.writer,
    auditor: input.auditor,
    summary: input.summary,
    audit: input.audit,
    credits: Math.round(input.credits * 10_000) / 10_000,
    aiStopped: input.aiStopped ?? null,
    notChecked,
  };
}
