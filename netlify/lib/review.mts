// Steps 6 and 7 of a morning (docs/architecture.md, How one morning flows): for each open run's latest
// session, the summary and the audit (and, as Phase 3 goes on, the tier). The caches make a repeat free,
// so the same step picks up runs a spent budget left unexplained yesterday. Bounded: at most
// REVIEW_RUNS_MAX runs per collection, and every gateway call is inside the day's budget.
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Gateway } from "./gateway.mts";
import { REVIEW_RUNS_MAX } from "./limits.mts";
import { diffs, runs, sessions } from "./schema.mts";
import { summarize } from "./summarize.mts";
import { audit } from "./audit.mts";

export type ReviewCounts = { reviewed: number; failed: number };

/** Reviews a workspace's open, finished runs. One run's error is logged and doesn't stop the others. */
export async function reviewWorkspace(db: Db, gateway: Gateway | null, workspaceId: string): Promise<ReviewCounts> {
  const counts: ReviewCounts = { reviewed: 0, failed: 0 };
  const open = await db
    .select({ runId: runs.id })
    .from(runs)
    .where(and(eq(runs.workspaceId, workspaceId), eq(runs.status, "open"), eq(runs.state, "done"), isNotNull(runs.latestSessionId)))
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

export async function reviewRun(db: Db, gateway: Gateway | null, workspaceId: string, runId: string): Promise<void> {
  const [row] = await db
    .select({ session: sessions, diff: diffs })
    .from(runs)
    .innerJoin(sessions, eq(sessions.id, runs.latestSessionId))
    .leftJoin(diffs, eq(diffs.id, sessions.diffId))
    .where(and(eq(runs.id, runId), eq(runs.workspaceId, workspaceId)));
  if (!row || !row.diff || !gateway) return;
  const diff = { hash: row.diff.hash, text: row.diff.text, files: row.diff.files };
  const summary = await summarize(db, gateway, { workspaceId, runId, diff, task: row.session.prompt, retryUnavailable: true });
  // The audit runs even without a summary (spent budget, unavailable): the claim is still checked.
  await audit(db, gateway, { workspaceId, runId, diff, claim: row.session.claim, summary, retryUnavailable: true });
}
