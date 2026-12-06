// Review that converges (build plan, Phase 4, task 4; docs/architecture.md, Decisions and send-backs). A
// send-back's follow-up session clears the flags it was sent for only when three checks pass:
// - Fixed: none of the (rule, file) pairs it was sent for is raised by the run's whole diff after it.
// - No new flags: the run's whole diff after it raises no (rule, file) pair the run hadn't raised before.
// - Nothing else: the follow-up's own diff touches only the files of the flags it was sent for.
// The checks are the scanner's rules over stored diffs: no AI. In the live workspace a pass clears the
// flags (flags.cleared_by); in the demo the replay's checks clear them for that visitor only.
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import type { Db } from "./db.mts";
import { parseDiff } from "./diff.mts";
import { scan } from "./scanner/index.mts";
import { diffs, flags, runs, sendBacks, sessions, sites } from "./schema.mts";

export type CheckPart = { ok: boolean; failed: string[] };
export type Checks = { fixed: CheckPart; noNewFlags: CheckPart; nothingElse: CheckPart; passed: boolean };
type Pair = { ruleId: string; file: string };

const key = (p: Pair) => `${p.ruleId}\u0000${p.file}`;
const label = (p: Pair) => (p.file === "*" ? `${p.ruleId} on the whole change` : `${p.ruleId} in ${p.file}`);
const unique = (list: string[]) => [...new Set(list)];

/** The three checks from the pairs sent for, raised before and after, and the files the follow-up touched. */
export function computeChecks(input: { sent: Pair[]; before: Pair[]; after: Pair[]; touched: string[]; afterFullyRead?: boolean }): Checks {
  const after = new Set(input.after.map(key));
  const before = new Set(input.before.map(key));
  const fixedFailed = unique(input.sent.filter((p) => after.has(key(p))).map(label));
  if (input.afterFullyRead === false) fixedFailed.push("the run's diff after it wasn't fully read");
  const newFailed = unique(input.after.filter((p) => !before.has(key(p))).map(label));
  const files = new Set(input.sent.map((p) => p.file));
  const elseFailed = files.has("*") ? [] : unique(input.touched.filter((f) => !files.has(f)));
  const fixed = { ok: fixedFailed.length === 0, failed: fixedFailed };
  const noNewFlags = { ok: newFailed.length === 0, failed: newFailed };
  const nothingElse = { ok: elseFailed.length === 0, failed: elseFailed };
  return { fixed, noNewFlags, nothingElse, passed: fixed.ok && noNewFlags.ok && nothingElse.ok };
}

/**
 * The checks of one follow-up session against the flags it was sent for, read from stored rows. Null
 * when the run's whole diff after it wasn't read (nothing to check against).
 */
export async function checkFollowUp(db: Db, runId: string, sessionId: string, sentFlagIds: string[]): Promise<Checks | null> {
  const [row] = await db
    .select({ session: sessions, rules: sites.rules, rulesPath: sites.rulesPath })
    .from(sessions)
    .innerJoin(runs, eq(runs.id, sessions.runId))
    .innerJoin(sites, eq(sites.id, runs.siteId))
    .where(and(eq(sessions.id, sessionId), eq(sessions.runId, runId)));
  if (!row?.session.runDiffId) return null;
  const [whole] = await db.select().from(diffs).where(eq(diffs.id, row.session.runDiffId));
  const own = row.session.diffId ? (await db.select({ files: diffs.files }).from(diffs).where(eq(diffs.id, row.session.diffId)))[0] : undefined;
  const sent = sentFlagIds.length ? await db.select({ ruleId: flags.ruleId, file: flags.file }).from(flags).where(and(eq(flags.runId, runId), inArray(flags.id, sentFlagIds))) : [];
  const before = await db
    .select({ ruleId: flags.ruleId, file: flags.file })
    .from(flags)
    .innerJoin(sessions, eq(sessions.id, flags.sessionId))
    .where(and(eq(flags.runId, runId), lt(sessions.n, row.session.n), eq(sessions.recorded, false)));
  const rules = { sensitivePaths: row.rules?.sensitivePaths ?? [], excludedPaths: row.rules?.excludedPaths ?? [], rulesPath: row.rulesPath };
  const after = scan(parseDiff(whole!.text), rules).map((f) => ({ ruleId: f.ruleId, file: f.file }));
  const touched = (own?.files ?? []).flatMap((f) => (f.oldPath && f.oldPath !== f.path ? [f.path, f.oldPath] : [f.path]));
  return computeChecks({ sent, before, after, touched, afterFullyRead: whole!.fullyRead });
}

/**
 * The live workspace, after a collection stores new sessions on a run: each started send-back whose
 * session arrived is checked; when its checks pass, the flags it was sent for, and the follow-up's own
 * flags on the same (rule, file), are cleared by it.
 */
export async function checkArrived(db: Db, runId: string, netlifySessionIds: string[]): Promise<void> {
  if (netlifySessionIds.length === 0) return;
  const arrived = await db
    .select({ sendBack: sendBacks, sessionId: sessions.id })
    .from(sendBacks)
    .innerJoin(sessions, and(eq(sessions.netlifySessionId, sendBacks.netlifySessionId), eq(sessions.runId, sendBacks.runId)))
    .where(and(eq(sendBacks.runId, runId), eq(sendBacks.state, "started"), inArray(sendBacks.netlifySessionId, netlifySessionIds)));
  for (const { sendBack: sb, sessionId } of arrived) {
    const checks = await checkFollowUp(db, runId, sessionId, sb.flagIds);
    await db.transaction(async (tx) => {
      await tx.update(sendBacks).set({ state: checks ? "checked" : "done", checks }).where(eq(sendBacks.id, sb.id));
      if (!checks?.passed) return;
      const sentPairs = await tx.select({ ruleId: flags.ruleId, file: flags.file }).from(flags).where(and(eq(flags.runId, runId), inArray(flags.id, sb.flagIds)));
      const same = sentPairs.map((p) => and(eq(flags.sessionId, sessionId), eq(flags.ruleId, p.ruleId), eq(flags.file, p.file)));
      await tx
        .update(flags)
        .set({ clearedBy: sb.id })
        .where(and(eq(flags.runId, runId), isNull(flags.clearedBy), or(inArray(flags.id, sb.flagIds.length ? sb.flagIds : ["00000000-0000-0000-0000-000000000000"]), ...same)));
    });
  }
}
