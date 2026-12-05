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
  /** What these checks can't see, in plain words. */
  notChecked: string[];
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
}): ReviewStamp {
  const files = input.diff?.files ?? [];
  const leftOut = input.coverage?.filesLeftOut ?? [];
  const notSent = files.filter((f) => !f.sentToModels).map((f) => f.path);
  const notChecked: string[] = [...ALWAYS_NOT_CHECKED];
  if (leftOut.length) notChecked.push(`Files over the size cap, not read by the models: ${leftOut.join(", ")}.`);
  if (notSent.length) notChecked.push(`Excluded paths and lock files, scanned by the rules but never sent to a model: ${notSent.join(", ")}.`);
  if (input.diff && !input.audit) notChecked.push("The claim: not audited yet (today's AI budget, or the gateway is off).");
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
    notChecked,
  };
}
