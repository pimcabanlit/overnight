// The read routes' logic (build plan, Phase 4, task 1; docs/architecture.md, Pages and their paths): the
// morning (the count by tier, the cards by tier, the collection and what it read) and one run (its
// story checked by the audit, its flags with their lines, its summary, its diff and its stamp).
// Read-only. Every query is filtered by the workspace named (REVIEW.md rule 5), and everything the
// pages show comes from stored rows (REVIEW.md rule 10): nothing here calls a model or the API.
import { and, desc, eq, gte, inArray, ne, or } from "drizzle-orm";
import { ERROR_MESSAGES, type ErrorCode } from "./agent-runners.mts";
import type { Db } from "./db.mts";
import { parseDiff } from "./diff.mts";
import { sentences } from "./audit.mts";
import { WAITING_STATES } from "./collector.mts";
import { MORNING_RUNS_MAX } from "./limits.mts";
import { RULES, RULES_VERSION } from "./scanner/index.mts";
import { audits, collections, decisions, diffs, flags, runs, sessions, sites, summaries, type LineRef } from "./schema.mts";
import type { ReviewStamp } from "./stamp.mts";
import { rankRuns, TIERS, type Tier, type TierReasons } from "./tiers.mts";
import { UUID } from "./internal-key.mts";
import { WORKSPACES, type Workspace } from "./sent.mts";

export type { Workspace };


export type CardFlag = {
  id: string;
  ruleId: string;
  severity: "person" | "look";
  file: string;
  /** Null only for a flag about a whole file or the whole diff. */
  lines: LineRef | null;
  reason: string;
  /** Cleared by a send-back whose checks passed (Phase 4, task 4). */
  cleared: boolean;
};

/** One sentence of the agent's claim, with the audit's verdict; verdict null when there's no audit yet. */
export type ClaimSentence = { text: string; verdict: "supported" | "unsupported" | "unchecked" | null; lines: LineRef[] };

export type Card = {
  id: string;
  title: string;
  /** The API's state: done, error, cancelled, or still working. */
  state: string;
  /** "waiting" (still working: no tier yet), "stopped" (cancelled), or "reviewed". */
  kind: "reviewed" | "waiting" | "stopped";
  tier: Tier | null;
  reasons: TierReasons | null;
  status: string;
  createdAt: string | null;
  doneAt: string | null;
  site: string;
  agent: string | null;
  model: string | null;
  previewUrl: string | null;
  claim: ClaimSentence[];
  /** ok (every sentence checked), unavailable (the answer didn't check out), or none (not audited yet). */
  audit: { status: "ok" | "unavailable" | "none"; mismatch: { text: string; lines: LineRef[] } | null; needsPerson: { reason: string; lines: LineRef[] } | null };
  summary: { status: "ok" | "unavailable"; sentences: { text: string; files: string[] }[]; untouched: string } | null;
  flags: CardFlag[];
  added: number;
  removed: number;
  files: number;
  /** False when part of the diff was over a size cap ("not fully read"). */
  fullyRead: boolean;
  /** The run made no changes. */
  noChanges: boolean;
  sendBacks: number;
  latestSessionId: string | null;
};

export type Morning = {
  workspace: Workspace;
  /** The latest collection, and the time of the last one that finished well (null for the seeded demo). */
  collection: { day: string; state: string; errorCode: string | null; message: string | null; finishedAt: string | null; runsSeen: number } | null;
  lastGoodAt: string | null;
  sites: number;
  /** Each site's team rules: its rules file, what the last read found, and how many entries it gave (Phase 5, task 2). */
  siteRules: { name: string; path: string; status: string | null; readAt: string | null; sensitivePaths: number; excludedPaths: number; notes: number }[];
  rules: { version: string; count: number };
  /** Runs on this morning whose review asked no model: today's AI budget was spent, or the gateway is off (Phase 5, task 3). */
  aiStopped: { budget: number; off: number };
  models: { writer: string[]; auditor: string[] };
  counts: Record<Tier, number>;
  /** Runs with a tier: the morning's total. */
  total: number;
  /** Runs with a tier that have been approved or archived. */
  cleared: number;
  runs: Card[];
};

export type DiffFileView = {
  path: string;
  oldPath: string | null;
  status: string;
  sentToModels: boolean;
  hunks: { lines: { kind: "+" | "-" | " "; text: string; oldNo: number | null; newNo: number | null }[] }[];
};

export type RunDetail = {
  card: Card;
  prompt: string;
  stamp: ReviewStamp | null;
  diff: { hash: string; files: DiffFileView[]; filesLeftOut: string[] } | null;
};

type RunRow = typeof runs.$inferSelect;

/** The morning: open runs, plus those decided since this morning's collection, ranked by tier. */
export async function morning(db: Db, workspace: Workspace): Promise<Morning> {
  const [latest] = await db.select().from(collections).where(eq(collections.workspaceId, workspace)).orderBy(desc(collections.day)).limit(1);
  const [good] = await db
    .select({ finishedAt: collections.finishedAt })
    .from(collections)
    .where(and(eq(collections.workspaceId, workspace), eq(collections.state, "done")))
    .orderBy(desc(collections.finishedAt))
    .limit(1);
  // A run decided since the latest collection opened stays on this morning (dimmed), so the count of
  // cleared runs is the morning's; anything decided before it has left.
  const since = latest?.to ?? new Date(0);
  const decidedToday = db
    .select({ runId: decisions.runId })
    .from(decisions)
    .where(and(eq(decisions.workspaceId, workspace), gte(decisions.createdAt, since)));
  const rows = await db
    .select()
    .from(runs)
    .where(and(eq(runs.workspaceId, workspace), or(eq(runs.status, "open"), and(ne(runs.status, "open"), inArray(runs.id, decidedToday)))))
    .orderBy(desc(runs.createdAt))
    .limit(MORNING_RUNS_MAX);
  const cards = await cardsFor(db, workspace, rankRuns(rows));
  const siteRows = await db.select().from(sites).where(eq(sites.workspaceId, workspace)).orderBy(sites.name);
  const allSites = siteRows.length;

  const counts = Object.fromEntries(TIERS.map((t) => [t, 0])) as Record<Tier, number>;
  let cleared = 0;
  for (const c of cards) {
    if (!c.tier) continue;
    counts[c.tier]++;
    if (c.status !== "open") cleared++;
  }
  const stamps = rows.map((r) => r.reviewStamp as ReviewStamp | null).filter((s): s is ReviewStamp => !!s);
  const named = (who: ReviewStamp["writer"]) => (who ? `${who.provider} · ${who.model}` : null);
  const distinct = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))].sort();
  return {
    workspace,
    collection: latest
      ? { day: latest.day, state: latest.state, errorCode: latest.errorCode, message: collectionMessage(latest.errorCode), finishedAt: latest.finishedAt?.toISOString() ?? null, runsSeen: latest.runsSeen }
      : null,
    lastGoodAt: good?.finishedAt?.toISOString() ?? null,
    sites: allSites,
    siteRules: siteRows.map((s) => ({
      name: s.name, path: s.rulesPath, status: s.rulesStatus, readAt: s.rulesReadAt?.toISOString() ?? null,
      sensitivePaths: s.rules?.sensitivePaths.length ?? 0, excludedPaths: s.rules?.excludedPaths.length ?? 0, notes: s.rules?.notes.length ?? 0,
    })),
    rules: { version: RULES_VERSION, count: RULES.length },
    aiStopped: { budget: stamps.filter((s) => s.aiStopped === "budget").length, off: stamps.filter((s) => s.aiStopped === "off").length },
    models: { writer: distinct(stamps.map((s) => named(s.writer))), auditor: distinct(stamps.map((s) => named(s.auditor))) },
    counts,
    total: cards.filter((c) => c.tier).length,
    cleared,
    runs: cards,
  };
}

/** What the page says about a failed collection, in plain words (architecture.md, the error table). */
export function collectionMessage(code: string | null): string | null {
  if (!code) return null;
  if (code in ERROR_MESSAGES) return ERROR_MESSAGES[code as ErrorCode];
  if (code === "handover_unauthorized") return "The collection couldn't start: the site's team login blocked it.";
  if (code === "handover_failed") return "The collection couldn't start its background work.";
  return "Something went wrong inside Overnight.";
}

/** One run, with its diff parsed for the page, or null when it isn't in this workspace. */
export async function runDetail(db: Db, workspace: Workspace, runId: string): Promise<RunDetail | null> {
  const [run] = await db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.workspaceId, workspace)));
  if (!run) return null;
  const [card] = await cardsFor(db, workspace, [run]);
  const [row] = run.latestSessionId
    ? await db
        .select({ prompt: sessions.prompt, diff: diffs })
        .from(sessions)
        .leftJoin(diffs, eq(diffs.id, sessions.diffId))
        .where(and(eq(sessions.id, run.latestSessionId), eq(sessions.runId, run.id)))
    : [];
  const stamp = (run.reviewStamp ?? null) as ReviewStamp | null;
  let diff: RunDetail["diff"] = null;
  if (row?.diff) {
    const sent = new Map(row.diff.files.map((f) => [f.path, f.sentToModels]));
    diff = {
      hash: row.diff.hash,
      filesLeftOut: stamp?.filesLeftOut ?? row.diff.files.filter((f) => !f.read).map((f) => f.path),
      files: parseDiff(row.diff.text).map((f) => ({
        path: f.path,
        oldPath: f.oldPath,
        status: f.status,
        sentToModels: sent.get(f.path) ?? false,
        hunks: f.hunks.map((h) => ({ lines: h.lines.map((l) => ({ kind: l.kind, text: l.text, oldNo: l.oldNo, newNo: l.newNo })) })),
      })),
    };
  }
  return { card: card!, prompt: row?.prompt ?? "", stamp, diff };
}

/** The cards for some runs of one workspace, in the order given: four queries, however many runs. */
async function cardsFor(db: Db, workspace: Workspace, list: RunRow[]): Promise<Card[]> {
  if (list.length === 0) return [];
  const runIds = list.map((r) => r.id);
  const sessionIds = list.map((r) => r.latestSessionId).filter((id): id is string => !!id);
  const sessionRows = sessionIds.length
    ? await db
        .select({ session: sessions, files: diffs.files, text: diffs.text, fullyRead: diffs.fullyRead })
        .from(sessions)
        .leftJoin(diffs, eq(diffs.id, sessions.diffId))
        .where(and(inArray(sessions.id, sessionIds), inArray(sessions.runId, runIds)))
    : [];
  const bySession = new Map(sessionRows.map((s) => [s.session.id, s]));
  const siteRows = await db.select({ id: sites.id, name: sites.name }).from(sites).where(eq(sites.workspaceId, workspace));
  const siteName = new Map(siteRows.map((s) => [s.id, s.name]));
  // Flags of the sessions the run has reached (a demo run's recorded send-back is played, not reached).
  const flagRows = await db
    .select({ flag: flags, n: sessions.n })
    .from(flags)
    .innerJoin(sessions, eq(sessions.id, flags.sessionId))
    .where(inArray(flags.runId, runIds));
  const stamps = list.map((r) => r.reviewStamp as ReviewStamp | null);
  const auditIds = stamps.map((s) => s?.audit?.callId).filter((id): id is string => !!id);
  const summaryIds = stamps.map((s) => s?.summary?.callId).filter((id): id is string => !!id);
  const auditRows = auditIds.length ? await db.select().from(audits).where(inArray(audits.callId, auditIds)) : [];
  const summaryRows = summaryIds.length ? await db.select().from(summaries).where(inArray(summaries.callId, summaryIds)) : [];

  return list.map((run, i) => {
    const s = run.latestSessionId ? bySession.get(run.latestSessionId) : undefined;
    const stamp = stamps[i];
    const reachedN = s?.session.n ?? 0;
    const files = s?.files ?? [];
    const a = stamp?.audit?.callId ? auditRows.find((x) => x.callId === stamp.audit!.callId) : undefined;
    const sum = stamp?.summary?.callId ? summaryRows.find((x) => x.callId === stamp.summary!.callId) : undefined;
    const marks = (a?.status === "ok" ? (a.marks as { source: string; sentence: string; verdict: "supported" | "unsupported" | "unchecked"; lines: LineRef[] }[] | null) : null) ?? null;
    const claimText = s?.session.claim ?? "";
    const claim: ClaimSentence[] = marks
      ? marks.filter((m) => m.source === "claim").map((m) => ({ text: m.sentence, verdict: m.verdict, lines: m.lines }))
      : sentences(claimText).map((text) => ({ text, verdict: null, lines: [] }));
    const waiting = WAITING_STATES.includes(run.state) || (run.state !== "done" && run.state !== "error" && run.state !== "cancelled");
    return {
      id: run.id,
      title: run.title,
      state: run.state,
      kind: run.state === "cancelled" ? "stopped" : waiting ? "waiting" : "reviewed",
      tier: (run.tier as Tier | null) ?? null,
      reasons: (run.tierReasons as TierReasons | null) ?? null,
      status: run.status,
      createdAt: run.createdAt?.toISOString() ?? null,
      doneAt: run.doneAt?.toISOString() ?? null,
      site: siteName.get(run.siteId) ?? "",
      agent: s?.session.agent ?? null,
      model: s?.session.model ?? null,
      previewUrl: run.previewUrl,
      claim,
      audit: {
        status: a ? (a.status === "ok" ? "ok" : "unavailable") : "none",
        mismatch: a?.status === "ok" ? ((a.mismatch as Card["audit"]["mismatch"]) ?? null) : null,
        needsPerson: a?.status === "ok" ? ((a.needsPerson as Card["audit"]["needsPerson"]) ?? null) : null,
      },
      summary: sum
        ? { status: sum.status === "ok" ? "ok" : "unavailable", sentences: sum.sentences ?? [], untouched: sum.untouched ?? "" }
        : null,
      flags: flagRows
        .filter((f) => f.flag.runId === run.id && f.n <= reachedN)
        .map(({ flag: f }) => ({
          id: f.id,
          ruleId: f.ruleId,
          severity: f.severity === "person" ? ("person" as const) : ("look" as const),
          file: f.file,
          lines: f.lineStart !== null && f.lineEnd !== null ? { file: f.file, start: f.lineStart, end: f.lineEnd, side: f.side === "old" ? ("old" as const) : ("new" as const) } : null,
          reason: f.reason,
          cleared: f.clearedBy !== null,
        }))
        .sort((x, y) => Number(x.severity === "look") - Number(y.severity === "look")),
      added: files.reduce((n, f) => n + f.added, 0),
      removed: files.reduce((n, f) => n + f.removed, 0),
      files: files.length,
      fullyRead: s?.fullyRead ?? true,
      noChanges: !!s && s.text === "",
      sendBacks: run.sendBacks,
      latestSessionId: run.latestSessionId,
    };
  });
}

const json = (status: number, body: unknown, cache: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=0, must-revalidate",
      ...(cache ? { "netlify-cdn-cache-control": cache.split("|")[0]!, "netlify-cache-tag": cache.split("|")[1]! } : {}),
    },
  });

/**
 * GET /api/morning?workspace=demo|live and GET /api/runs/:id?workspace=demo|live. A bad workspace or run
 * ID is 400; a run that isn't in the workspace is 404, so another workspace's runs can't be probed. The
 * demo is cached on the CDN until its data changes (a deploy, or a purge of the `demo` tag); the live
 * workspace for a minute. No response here depends on a cookie, so caching them is safe.
 */
export async function handleRead(req: Request, runId: string | undefined, db: () => Promise<Db>): Promise<Response> {
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" }, null);
  const workspace = new URL(req.url).searchParams.get("workspace") ?? "demo";
  if (!(WORKSPACES as readonly string[]).includes(workspace)) return json(400, { error: "bad_workspace" }, null);
  if (runId !== undefined && !UUID.test(runId)) return json(400, { error: "bad_run_id" }, null);
  const cache = workspace === "demo" ? "public, durable, s-maxage=3600, stale-while-revalidate=604800|demo" : "public, s-maxage=60|live";
  const d = await db();
  if (runId === undefined) return json(200, await morning(d, workspace as Workspace), cache);
  const body = await runDetail(d, workspace as Workspace, runId);
  return body ? json(200, body, cache) : json(404, { error: "not_found" }, null);
}
