// The collector: docs/architecture.md, How one morning flows, steps 1 to 5 and 8, with steps 6 and 7
// (the summary, the audit and the tier) in netlify/lib/review.mts. Every Agent Runners call goes through the
// module; every write is bounded (one row per run, session and diff, at most FLAGS_PER_DIFF_MAX flags).
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { AgentRunnersError, type AgentRunners, type ApiRun, type ApiSession } from "./agent-runners.mts";
import type { Db } from "./db.mts";
import type { Gateway } from "./gateway.mts";
import { writeBigPicture } from "./briefing.mts";
import { reviewWorkspace } from "./review.mts";
import { refreshRules } from "./team-rules.mts";
import { checkArrived } from "./converge.mts";
import { prepareDiff, redactSecrets, sanitize } from "./diff.mts";
import { CLAIM_MAX_CHARS, PROMPT_MAX_CHARS, TITLE_MAX_CHARS } from "./limits.mts";
import { RULES_VERSION, scan } from "./scanner/index.mts";
import { collections, decisions, diffs, flags, runs, sendBacks, sessions, sites, workspaces } from "./schema.mts";

/** Run states that may still change: stored, then read again at the next collection. */
export const WAITING_STATES = ["new", "running", "await_input", "interrupted"];
const FIRST_WINDOW_MS = 24 * 60 * 60 * 1000;

export type Counts = { runsSeen: number; runsNew: number; sessionsNew: number };
export type CollectionOutcome = { state: "done"; counts: Counts } | { state: "failed"; errorCode: string; counts: Counts } | { state: "skipped" };

/** Untrusted text from the API, made safe to store: control characters out, secrets redacted, capped. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return redactSecrets(sanitize(value)).slice(0, max);
}
function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}
function cleanDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t);
}
const cleanShort = (value: unknown) => (typeof value === "string" && value ? sanitize(value).slice(0, 100) : null);

/**
 * Step 1: opens today's collection for a workspace (one a day: a second call the same UTC day returns
 * null and adds nothing). The window starts where the last finished collection ended, or 24 hours back.
 */
export async function openCollection(db: Db, workspaceId: string, now: Date): Promise<{ id: string } | null> {
  const [last] = await db
    .select({ to: collections.to })
    .from(collections)
    .where(and(eq(collections.workspaceId, workspaceId), eq(collections.state, "done")))
    .orderBy(desc(collections.to))
    .limit(1);
  const from = last?.to ?? new Date(now.getTime() - FIRST_WINDOW_MS);
  const [row] = await db
    .insert(collections)
    .values({ workspaceId, day: now.toISOString().slice(0, 10), from, to: now, state: "queued" })
    .onConflictDoNothing({ target: [collections.workspaceId, collections.day] })
    .returning({ id: collections.id });
  return row ?? null;
}

/**
 * Steps 2 to 8 for one queued collection. Claims it first (queued to running), so a retried or
 * repeated call does nothing. An Agent Runners error ends it as failed with the module's code.
 */
export async function runCollection(
  db: Db,
  api: AgentRunners,
  collectionId: string,
  now: () => Date = () => new Date(),
  opts: { gateway?: Gateway | null; rulesFetch?: typeof fetch | null } = {},
): Promise<CollectionOutcome> {
  const [claimed] = await db
    .update(collections)
    .set({ state: "running", startedAt: now() })
    .where(and(eq(collections.id, collectionId), eq(collections.state, "queued")))
    .returning();
  if (!claimed) return { state: "skipped" };

  const counts: Counts = { runsSeen: 0, runsNew: 0, sessionsNew: 0 };
  try {
    await collectWorkspace(db, api, claimed.workspaceId, claimed.from, claimed.to, counts, opts.rulesFetch ?? null, now);
    // Steps 6 and 7. With no gateway (no budget or models set), nothing is sent to a model.
    await reviewWorkspace(db, opts.gateway ?? null, claimed.workspaceId);
    // The morning briefing's bigger picture: one small writer call, once per morning, never failing the collection.
    await writeBigPicture(db, opts.gateway ?? null, claimed.workspaceId, collectionId);
    await db.update(collections).set({ state: "done", finishedAt: now(), ...counts }).where(eq(collections.id, collectionId));
    return { state: "done", counts };
  } catch (error) {
    const errorCode = error instanceof AgentRunnersError ? error.code : "internal";
    await db.update(collections).set({ state: "failed", errorCode, finishedAt: now(), ...counts }).where(eq(collections.id, collectionId));
    // Logs carry IDs and codes only, never a token, a diff or a response body.
    console.error(`collect ${collectionId} failed: ${errorCode}${error instanceof AgentRunnersError ? "" : ` ${(error as Error)?.name ?? "error"}`}`);
    return { state: "failed", errorCode, counts };
  }
}

async function collectWorkspace(db: Db, api: AgentRunners, workspaceId: string, from: Date, to: Date, counts: Counts, rulesFetch: typeof fetch | null, now: () => Date) {
  const watched = await db.select().from(sites).where(eq(sites.workspaceId, workspaceId));
  const [ws] = await db.select({ replays: workspaces.replaysSendBacks }).from(workspaces).where(eq(workspaces.id, workspaceId));
  for (const stored of watched) {
    // The team's rules, read from the site's production URL before any run is scanned (Phase 5, task 2):
    // never from a run's diff, so a run that edits the file is reviewed by the rules it tried to change.
    const site = rulesFetch ? await refreshRules(db, stored, rulesFetch, now()) : stored;
    const listed = await api.listRuns({ siteId: site.netlifySiteId, accountId: site.netlifyAccountId, from, to });
    const seen = new Set(listed.map((r) => r.id));
    // Runs stored while still working, or sent back since, created before this window: read again by ID.
    const sentBack = db.select({ runId: sendBacks.runId }).from(sendBacks).where(eq(sendBacks.state, "started"));
    const waiting = await db
      .select({ netlifyRunId: runs.netlifyRunId })
      .from(runs)
      .where(and(eq(runs.workspaceId, workspaceId), eq(runs.siteId, site.id), or(inArray(runs.state, WAITING_STATES), inArray(runs.id, sentBack))));
    const again: ApiRun[] = [];
    for (const w of waiting) {
      if (seen.has(w.netlifyRunId)) continue;
      try {
        again.push(await api.getRun(w.netlifyRunId));
      } catch (error) {
        // A run deleted since it was stored: keep its last state and move on; anything else ends the collection.
        if (error instanceof AgentRunnersError && error.code === "not_found") continue;
        throw error;
      }
    }
    for (const run of [...listed, ...again]) await collectRun(db, api, workspaceId, site, run, counts, ws?.replays ?? false);
  }
}

type SiteRow = typeof sites.$inferSelect;

/**
 * One run. A session found on a run already stored is a send-back. In a workspace that replays
 * send-backs (the demo), it is stored as the run's recording and is played on a visitor's click, never
 * reached by the run itself. Elsewhere it becomes the run's latest session, and an approval of the run
 * no longer counts: the run opens again, with a `reopen` decision by the collector in the audit trail.
 */
async function collectRun(db: Db, api: AgentRunners, workspaceId: string, site: SiteRow, run: ApiRun, counts: Counts, replays: boolean) {
  if (typeof run.id !== "string" || !run.id) return;
  counts.runsSeen++;
  const state = cleanShort(run.state) ?? "unknown";
  const fields = {
    title: cleanText(run.title, TITLE_MAX_CHARS),
    state,
    branch: cleanShort(run.branch),
    previewUrl: cleanUrl(run.latest_session_deploy_url),
    createdAt: cleanDate(run.created_at),
    doneAt: cleanDate(run.done_at),
  };
  const [existing] = await db
    .select({ id: runs.id, status: runs.status, latestSessionId: runs.latestSessionId })
    .from(runs)
    .where(and(eq(runs.workspaceId, workspaceId), eq(runs.netlifyRunId, run.id)));
  let runId: string;
  if (existing) {
    runId = existing.id;
    await db.update(runs).set(fields).where(eq(runs.id, runId));
  } else {
    const [inserted] = await db.insert(runs).values({ workspaceId, siteId: site.id, netlifyRunId: run.id, ...fields }).returning({ id: runs.id });
    runId = inserted!.id;
    counts.runsNew++;
  }
  // A run still working is read again next time; a failed or cancelled one is stored and shown as such.
  if (state !== "done") return;

  const apiSessions = (await api.listSessions(run.id)).filter((s) => typeof s.id === "string" && s.id);
  const stored = await db.select({ netlifySessionId: sessions.netlifySessionId, n: sessions.n }).from(sessions).where(eq(sessions.runId, runId));
  const known = new Set(stored.map((s) => s.netlifySessionId));
  const fresh = apiSessions.filter((s) => !known.has(s.id));
  if (fresh.length === 0) return;

  const firstTime = stored.length === 0;
  const recorded = replays && !firstTime;
  const rulesInput = { sensitivePaths: site.rules?.sensitivePaths ?? [], excludedPaths: site.rules?.excludedPaths ?? [], rulesPath: site.rulesPath };
  let n = stored.reduce((max, s) => Math.max(max, s.n), 0);

  // The diff each new session is reviewed on. A run seen for the first time: the run's whole diff, on
  // its latest session. A session added later (a send-back): its own result_diff (spike 1 confirms), or
  // the run's whole diff when the API gives none, so a session is never reviewed on less than it changed.
  // The last new session also keeps the run's whole diff after it, which a send-back's checks read.
  type Got = Awaited<ReturnType<AgentRunners["getDiff"]>>;
  const planned: { session: ApiSession; diff: Got | "none"; whole: Got | "none" }[] = [];
  let runDiff: Awaited<ReturnType<AgentRunners["getDiff"]>> | undefined;
  const wholeRun = async () => (runDiff === undefined ? (runDiff = await api.getDiff(run.id)) : runDiff);
  for (const [i, s] of fresh.entries()) {
    const last = i === fresh.length - 1;
    const whole = last ? await wholeRun() : "none";
    if (firstTime) planned.push({ session: s, diff: whole, whole });
    else if (typeof s.result_diff === "string" && s.result_diff) {
      planned.push({ session: s, diff: { text: s.result_diff, bytesReceived: Buffer.byteLength(s.result_diff), complete: true }, whole });
    } else planned.push({ session: s, diff: await wholeRun(), whole });
  }

  await db.transaction(async (tx) => {
    let latest: string | null = null;
    const store = async (got: Got) => {
      const prepared = prepareDiff(got?.text ?? "", { bytesReceived: got?.bytesReceived ?? 0, complete: got?.complete ?? true, excludedPaths: rulesInput.excludedPaths });
      await tx
        .insert(diffs)
        .values({ hash: prepared.hash, text: prepared.text, bytesReceived: prepared.bytesReceived, files: prepared.files, fullyRead: prepared.fullyRead })
        .onConflictDoNothing({ target: diffs.hash });
      const [d] = await tx.select({ id: diffs.id }).from(diffs).where(eq(diffs.hash, prepared.hash));
      return { id: d!.id, prepared };
    };
    for (const { session: s, diff, whole } of planned) {
      let diffId: string | null = null;
      let scanned: ReturnType<typeof scan> = [];
      if (diff !== "none") {
        const stored = await store(diff);
        diffId = stored.id;
        scanned = scan(stored.prepared.parsed, rulesInput);
      }
      const runDiffId = whole === "none" ? null : whole === diff ? diffId : (await store(whole)).id;
      n++;
      const credits = s.usage?.total_credits_cost;
      const [row] = await tx
        .insert(sessions)
        .values({
          runId,
          netlifySessionId: s.id,
          n,
          prompt: cleanText(s.prompt, PROMPT_MAX_CHARS),
          claim: cleanText(s.result, CLAIM_MAX_CHARS),
          agent: cleanShort(s.agent_config?.agent),
          model: cleanShort(s.agent_config?.model),
          state: cleanShort(s.state) ?? "unknown",
          credits: typeof credits === "number" && Number.isFinite(credits) ? credits.toFixed(4) : null,
          deployUrl: cleanUrl(s.deploy_url),
          diffId,
          runDiffId,
          rulesVersion: diff !== "none" ? RULES_VERSION : null,
          isSendBack: n > 1,
          recorded,
        })
        .returning({ id: sessions.id });
      latest = row!.id;
      if (scanned.length) {
        await tx.insert(flags).values(scanned.map((f) => ({ runId, sessionId: row!.id, rulesVersion: RULES_VERSION, ...f })));
      }
      counts.sessionsNew++;
    }
    if (!latest || recorded) return;
    await tx.update(runs).set({ latestSessionId: latest }).where(eq(runs.id, runId));
    if (existing?.status === "approved") {
      await tx.update(runs).set({ status: "open" }).where(and(eq(runs.id, runId), eq(runs.workspaceId, workspaceId)));
      await tx.insert(decisions).values({ workspaceId, runId, sessionId: latest, actorKind: "system", actorId: "collector", action: "reopen", detail: { approvedSession: existing.latestSessionId } });
    }
  });
  // A send-back's session has arrived: its three checks, and its flags cleared when they pass (Phase 4, task 4).
  if (!recorded) await checkArrived(db, runId, fresh.map((s) => s.id));
}
