// Steps 6 and 7 of a morning (docs/architecture.md, How one morning flows): for each open run's latest
// session, the summary and the audit, then the tier (netlify/lib/tiers.mts), stored with its reasons. The caches make a repeat free,
// so the same step picks up runs a spent budget left unexplained yesterday. Bounded: at most
// REVIEW_RUNS_MAX runs per collection, and every gateway call is inside the day's budget.
import { and, desc, eq, inArray, isNull, lte, sum } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Gateway } from "./gateway.mts";
import { REVIEW_RUNS_MAX } from "./limits.mts";
import { audits, diffs, flags, gatewayCalls, runs, sessions, summaries } from "./schema.mts";
import { buildStamp, type AiStopped, type ReviewStamp } from "./stamp.mts";
import { computeTier } from "./tiers.mts";
import { modelView } from "./model-input.mts";
import type { DiffFile } from "./schema.mts";
import { summarize, type SummaryRow } from "./summarize.mts";
import { audit, claimHash, type Audit, type AuditRow, type Finding, type Mark } from "./audit.mts";

export type ReviewCounts = { reviewed: number; failed: number };

/**
 * Reviews a workspace's open runs that are done or in error (an error run gets its tier with no model
 * call). One run's error is logged and doesn't stop the others.
 */
export async function reviewWorkspace(db: Db, gateway: Gateway | null, workspaceId: string): Promise<ReviewCounts> {
  const counts: ReviewCounts = { reviewed: 0, failed: 0 };
  const open = await db
    .select({ runId: runs.id })
    .from(runs)
    .where(and(eq(runs.workspaceId, workspaceId), eq(runs.status, "open"), inArray(runs.state, ["done", "error"])))
    .orderBy(desc(runs.createdAt))
    .limit(REVIEW_RUNS_MAX);
  for (const { runId } of open) {
    try {
      await reviewRun(db, gateway, workspaceId, runId);
      counts.reviewed++;
    } catch (error) {
      counts.failed++;
      // IDs and the error's name only: never a diff, a prompt or a model's answer.
      console.error(`review ${runId} failed: ${(error as Error)?.name ?? "error"}`);
    }
  }
  return counts;
}

/** One run: the summary and the audit of its latest session (when a gateway is set), then its tier. */
export async function reviewRun(db: Db, gateway: Gateway | null, workspaceId: string, runId: string): Promise<void> {
  const [run] = await db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.workspaceId, workspaceId)));
  if (!run) return;
  const [row] = run.latestSessionId
    ? await db
        .select({ session: sessions, diff: diffs })
        .from(sessions)
        .leftJoin(diffs, eq(diffs.id, sessions.diffId))
        .where(and(eq(sessions.id, run.latestSessionId), eq(sessions.runId, run.id)))
    : [];

  let audited: AuditRow | null = null;
  let summary: SummaryRow | null = null;
  if (row?.diff && gateway && run.state === "done") {
    const diff = { hash: row.diff.hash, text: row.diff.text, files: row.diff.files };
    summary = await summarize(db, gateway, { workspaceId, runId, diff, task: row.session.prompt, retryUnavailable: true });
    // The audit runs even without a summary (spent budget, unavailable): the claim is still checked.
    audited = await audit(db, gateway, { workspaceId, runId, diff, claim: row.session.claim, summary, retryUnavailable: true });
  } else if (row?.diff && run.state === "done") {
    // No gateway this time: the latest stored audit for this diff and claim still counts.
    audited = await latestAudit(db, row.diff.hash, claimHash(row.session.claim));
    if (audited?.summaryId) summary = (await db.select().from(summaries).where(eq(summaries.id, audited.summaryId)))[0] ?? null;
  }

  const cover = row?.diff ? coverage(row.diff) : null;
  // Why no model was asked, said on the stamp and counted on the morning (Phase 5, task 3).
  let aiStopped: AiStopped = null;
  if (row?.diff && run.state === "done") {
    if (!gateway && !audited) aiStopped = "off";
    else if (gateway) {
      // The latest summary or audit call for this run was refused by today's budget.
      for (const purpose of ["summary", "audit"]) {
        const [last] = await db
          .select({ outcome: gatewayCalls.outcome })
          .from(gatewayCalls)
          .where(and(eq(gatewayCalls.runId, run.id), eq(gatewayCalls.workspaceId, workspaceId), eq(gatewayCalls.purpose, purpose)))
          .orderBy(desc(gatewayCalls.createdAt))
          .limit(1);
        if (last?.outcome === "refused_budget") aiStopped = "budget";
      }
    }
  }
  // The flags the run has reached: a demo run's recorded send-back is played on a click, not reached.
  const open = (
    await db
      .select({ flag: flags })
      .from(flags)
      .innerJoin(sessions, eq(sessions.id, flags.sessionId))
      .where(and(eq(flags.runId, run.id), isNull(flags.clearedBy), lte(sessions.n, row?.session.n ?? 0)))
  ).map((r) => r.flag);
  const result = computeTier({
    runState: run.state,
    flags: open,
    diff: cover,
    audit: audited && {
      status: audited.status,
      marks: audited.marks as Mark[] | null,
      mismatch: audited.mismatch as Finding | null,
      needsPerson: audited.needsPerson as Audit["needsPerson"],
    },
  });
  await db
    .update(runs)
    .set({ tier: result?.tier ?? null, tierReasons: result?.reasons ?? null, reviewStamp: await stampFor(db, workspaceId, run.id, row ?? null, cover, summary, audited, aiStopped) })
    .where(and(eq(runs.id, run.id), eq(runs.workspaceId, workspaceId)));
}

/** The run's review stamp: what this review read, which models and prompts, and what its calls cost. */
async function stampFor(
  db: Db,
  workspaceId: string,
  runId: string,
  row: { session: typeof sessions.$inferSelect; diff: typeof diffs.$inferSelect | null } | null,
  cover: ReturnType<typeof coverage> | null,
  summary: SummaryRow | null,
  audited: AuditRow | null,
  aiStopped: AiStopped,
): Promise<ReviewStamp> {
  const callIds = [summary?.callId, audited?.callId].filter((id): id is string => !!id);
  const calls = callIds.length ? await db.select({ id: gatewayCalls.id, provider: gatewayCalls.provider, model: gatewayCalls.model }).from(gatewayCalls).where(inArray(gatewayCalls.id, callIds)) : [];
  const who = (id: string | null | undefined) => {
    const c = calls.find((x) => x.id === id);
    return c ? { provider: c.provider, model: c.model } : null;
  };
  const [spent] = await db.select({ credits: sum(gatewayCalls.credits) }).from(gatewayCalls).where(and(eq(gatewayCalls.runId, runId), eq(gatewayCalls.workspaceId, workspaceId)));
  return buildStamp({
    now: new Date(),
    session: row ? { id: row.session.id, netlifySessionId: row.session.netlifySessionId, n: row.session.n } : null,
    diff: row?.diff ? { hash: row.diff.hash, files: row.diff.files } : null,
    rulesVersion: row?.session.rulesVersion ?? null,
    coverage: cover,
    writer: who(summary?.callId),
    auditor: who(audited?.callId),
    summary: summary && { status: summary.status, promptVersion: summary.promptVersion, callId: summary.callId },
    audit: audited && { status: audited.status, promptVersion: audited.promptVersion, callId: audited.callId },
    credits: Number(spent?.credits ?? 0),
    aiStopped,
  });
}

/**
 * What the review read: a diff is fully read only when the collector stored all of it and the models were
 * shown every file they may read. Files cut at MODEL_INPUT_MAX_CHARS count as left out, like those cut at
 * DIFF_MAX_BYTES, so an audit of part of a diff can never make the run skim.
 */
export function coverage(diff: { text: string; files: DiffFile[]; fullyRead: boolean }) {
  const left = modelView(diff.text, diff.files).filesLeftOut;
  return { empty: diff.text === "", fullyRead: diff.fullyRead && left.length === 0, filesLeftOut: left };
}

async function latestAudit(db: Db, diffHash: string, cHash: string): Promise<AuditRow | null> {
  const [a] = await db
    .select({ audit: audits })
    .from(audits)
    .leftJoin(gatewayCalls, eq(gatewayCalls.id, audits.callId))
    .where(and(eq(audits.diffHash, diffHash), eq(audits.claimHash, cHash)))
    .orderBy(desc(gatewayCalls.createdAt))
    .limit(1);
  return a?.audit ?? null;
}
