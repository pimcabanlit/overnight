// Trends (build plan, Phase 5, task 1; docs/architecture.md, Trends; look-and-feel.md, Trends): what the
// mornings teach, counted from stored rows only (REVIEW.md rule 10). A morning is a finished collection;
// its runs are those created inside its window. What the morning holds (runs by tier, flagged paths,
// audit catches) is the same for everyone; what a person did (answers, send-backs, approvals) is counted
// for one actor only: a demo visitor counts their own rows, and the live workspace counts its reviewer's.
// Read-only, and every query is filtered by the workspace named (REVIEW.md rule 5).
import { and, desc, eq, gt, inArray, isNotNull, lte } from "drizzle-orm";
import { REVIEWER_ID, visitorOf, type Actor } from "./actors.mts";
import type { Checks } from "./converge.mts";
import type { Db } from "./db.mts";
import { RULES } from "./scanner/index.mts";
import { answers, collections, decisions, flags, runs, sendBacks, sessions } from "./schema.mts";
import type { Workspace } from "./sent.mts";
import { standing } from "./standing.mts";
import { TIERS, type Tier, type TierReasons } from "./tiers.mts";

/** The ranges a person can pick: the last 7 or 14 mornings. */
export const TREND_RANGES = [7, 14] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
/** Paths listed in "paths that keep getting flagged", at most. */
export const TREND_PATHS_MAX = 8;
/** What one skim run cleared is taken to save: a full read of its diff. An assumption, and the page says so. */
export const MINUTES_PER_SKIM_RUN = 5;
/** A rule is "likely noise" once it has this many answers and more than half are "wrong" or "doesn't matter". */
export const NOISE_MIN_ANSWERS = 2;

export type RuleAnswers = { ruleId: string; fixed: number; intentional: number; doesntMatter: number; wrong: number; total: number; noisy: boolean };
export type AgentTrend = {
  agent: string;
  /** Reviewed runs by this agent in the range. */
  runs: number;
  /** Of them, runs this person sent back at least once. */
  sentBack: number;
  /** This person's send-backs on them (refusals by the API aren't counted). */
  sendBacks: number;
  /** Runs this person approved, and the mean send-backs before each approval (0 when approved as is). */
  approved: number;
  roundsToApprove: number | null;
};

export type Trends = {
  workspace: Workspace;
  range: TrendRange;
  /** Whose decisions are counted: nobody's (the demo before a visitor acts), a demo visitor's own, or the live reviewer's. */
  actor: "none" | "visitor" | "reviewer";
  /** Finished collections in the workspace, all time: the range toggle shows only when there are more than 7. */
  morningsAvailable: number;
  /** The mornings in range, oldest first, with their reviewed runs by tier. */
  mornings: { day: string; counts: Record<Tier, number>; total: number }[];
  totals: {
    runsReviewed: number;
    sendBacks: number;
    /** Send-backs whose first round passed its three checks. */
    convergedFirstRound: number;
    /** Distinct flags answered by this person, or fixed by their send-back whose checks passed. */
    flagsAnswered: number;
    /** Runs whose audit found a claim sentence the diff doesn't support, or what the claim leaves out. */
    auditCatches: number;
  };
  /** Folders (or root files) flagged most, by runs then flags. */
  paths: { path: string; runs: number; flags: number }[];
  /** Each rule's answers by this person, most answered first. */
  rules: RuleAnswers[];
  agents: AgentTrend[];
  /** Skim runs this person approved or archived, and the minutes that's taken to save. */
  attention: { skimCleared: number; minutesPerRun: number; minutes: number };
};

/** The folder a flag's file is in ("src/auth/"), or the file itself at the root ("package.json"). */
export function pathOf(file: string): string {
  const i = file.lastIndexOf("/");
  return i < 0 ? file : file.slice(0, i + 1);
}

export function parseRange(value: string | null): TrendRange | null {
  if (value === null || value === "") return 14;
  const n = Number(value);
  return (TREND_RANGES as readonly number[]).includes(n) ? (n as TrendRange) : null;
}

/** The trends of a workspace over its last `range` mornings, with one actor's decisions (or none). */
export async function trends(db: Db, workspace: Workspace, range: TrendRange, actor: Actor | null): Promise<Trends> {
  const done = and(eq(collections.workspaceId, workspace), eq(collections.state, "done"));
  const all = await db.select({ day: collections.day, from: collections.from, to: collections.to }).from(collections).where(done).orderBy(desc(collections.to));
  const windows = all.slice(0, range).reverse();
  const empty = (): Record<Tier, number> => Object.fromEntries(TIERS.map((t) => [t, 0])) as Record<Tier, number>;
  const mornings = windows.map((w) => ({ day: w.day, counts: empty(), total: 0 }));
  const base: Trends = {
    workspace, range, actor: actor?.kind ?? "none", morningsAvailable: all.length, mornings,
    totals: { runsReviewed: 0, sendBacks: 0, convergedFirstRound: 0, flagsAnswered: 0, auditCatches: 0 },
    paths: [], rules: [], agents: [], attention: { skimCleared: 0, minutesPerRun: MINUTES_PER_SKIM_RUN, minutes: 0 },
  };
  if (windows.length === 0) return base;

  // The reviewed runs created inside one of the windows (done collections' windows never overlap).
  const earliest = windows[0]!.from;
  const latest = windows.at(-1)!.to;
  const candidates = await db
    .select({ id: runs.id, tier: runs.tier, createdAt: runs.createdAt, latestSessionId: runs.latestSessionId, tierReasons: runs.tierReasons, agent: sessions.agent, n: sessions.n })
    .from(runs)
    .leftJoin(sessions, eq(sessions.id, runs.latestSessionId))
    .where(and(eq(runs.workspaceId, workspace), isNotNull(runs.tier), gt(runs.createdAt, earliest), lte(runs.createdAt, latest)));
  const inRange = candidates.filter((r) => {
    const i = windows.findIndex((w) => r.createdAt! > w.from && r.createdAt! <= w.to);
    if (i < 0) return false;
    mornings[i]!.counts[r.tier as Tier]++;
    mornings[i]!.total++;
    return true;
  });
  base.totals.runsReviewed = inRange.length;
  base.totals.auditCatches = inRange.filter((r) => ((r.tierReasons as TierReasons | null)?.reasons ?? []).some((x) => x.kind === "unsupported_claim" || x.kind === "mismatch")).length;
  if (inRange.length === 0) return base;
  const runIds = inRange.map((r) => r.id);
  const byRun = new Map(inRange.map((r) => [r.id, r]));

  // Flags of the sessions each run has reached (a demo run's recording is played, never reached).
  const flagRows = await db
    .select({ id: flags.id, runId: flags.runId, ruleId: flags.ruleId, file: flags.file, n: sessions.n })
    .from(flags)
    .innerJoin(sessions, eq(sessions.id, flags.sessionId))
    .where(inArray(flags.runId, runIds));
  const reached = flagRows.filter((f) => f.n <= (byRun.get(f.runId)!.n ?? 0));
  const paths = new Map<string, { runs: Set<string>; flags: number }>();
  for (const f of reached) {
    if (f.file === "*") continue;
    const p = paths.get(pathOf(f.file)) ?? { runs: new Set(), flags: 0 };
    p.runs.add(f.runId);
    p.flags++;
    paths.set(pathOf(f.file), p);
  }
  base.paths = [...paths.entries()]
    .map(([path, p]) => ({ path, runs: p.runs.size, flags: p.flags }))
    .sort((a, b) => b.runs - a.runs || b.flags - a.flags || a.path.localeCompare(b.path))
    .slice(0, TREND_PATHS_MAX);

  const agentOf = (runId: string) => byRun.get(runId)!.agent ?? "unknown agent";
  const agents = new Map<string, AgentTrend>();
  for (const r of inRange) {
    const a = agents.get(agentOf(r.id)) ?? { agent: agentOf(r.id), runs: 0, sentBack: 0, sendBacks: 0, approved: 0, roundsToApprove: null };
    a.runs++;
    agents.set(a.agent, a);
  }
  if (!actor) {
    base.agents = [...agents.values()].sort((a, b) => a.agent.localeCompare(b.agent));
    return base;
  }

  // This person's rows on those runs.
  const mineOn = and(eq(decisions.workspaceId, workspace), eq(decisions.actorKind, actor.kind), eq(decisions.actorId, actor.id), inArray(decisions.runId, runIds));
  const myAnswers = reached.length
    ? await db
        .select({ flagId: answers.flagId, answer: answers.answer })
        .from(answers)
        .where(and(eq(answers.workspaceId, workspace), eq(answers.actorKind, actor.kind), eq(answers.actorId, actor.id), inArray(answers.flagId, reached.map((f) => f.id))))
    : [];
  const mySends = (
    await db
      .select({ runId: sendBacks.runId, round: sendBacks.round, state: sendBacks.state, flagIds: sendBacks.flagIds, checks: sendBacks.checks })
      .from(sendBacks)
      .innerJoin(decisions, eq(decisions.id, sendBacks.decisionId))
      .where(and(mineOn, eq(decisions.runId, sendBacks.runId)))
  ).filter((s) => s.state !== "refused");
  const myDecisions = await db
    .select({ runId: decisions.runId, sessionId: decisions.sessionId, action: decisions.action, createdAt: decisions.createdAt })
    .from(decisions)
    .where(and(mineOn, inArray(decisions.action, ["approve", "archive"])));
  const decided = myDecisions.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() }));

  const passed = (s: (typeof mySends)[number]) => (s.checks as Checks | null)?.passed === true;
  base.totals.sendBacks = mySends.length;
  base.totals.convergedFirstRound = mySends.filter((s) => s.round === 1 && passed(s)).length;

  const ruleOf = new Map(reached.map((f) => [f.id, f.ruleId]));
  const fixed = new Set(mySends.filter(passed).flatMap((s) => s.flagIds).filter((id) => ruleOf.has(id)));
  base.totals.flagsAnswered = new Set([...myAnswers.map((a) => a.flagId), ...fixed]).size;
  const rules = new Map<string, RuleAnswers>();
  const tally = (flagId: string, answer: string) => {
    const ruleId = ruleOf.get(flagId)!;
    const r = rules.get(ruleId) ?? { ruleId, fixed: 0, intentional: 0, doesntMatter: 0, wrong: 0, total: 0, noisy: false };
    if (answer === "fixed") r.fixed++;
    else if (answer === "intentional") r.intentional++;
    else if (answer === "doesnt_matter") r.doesntMatter++;
    else if (answer === "wrong") r.wrong++;
    else return;
    r.total++;
    rules.set(ruleId, r);
  };
  // A flag fixed by a send-back counts as fixed, whatever this person answered on it before.
  for (const id of fixed) tally(id, "fixed");
  for (const a of myAnswers) if (!fixed.has(a.flagId)) tally(a.flagId, a.answer);
  const order = RULES.map((r) => r.id);
  base.rules = [...rules.values()]
    .map((r) => ({ ...r, noisy: r.total >= NOISE_MIN_ANSWERS && (r.wrong + r.doesntMatter) * 2 > r.total }))
    .sort((a, b) => b.total - a.total || order.indexOf(a.ruleId) - order.indexOf(b.ruleId));

  let skimCleared = 0;
  const rounds = new Map<string, number[]>();
  for (const r of inRange) {
    const s = standing(decided, r.id, r.latestSessionId);
    const a = agents.get(agentOf(r.id))!;
    const sends = mySends.filter((x) => x.runId === r.id).length;
    a.sendBacks += sends;
    if (sends > 0) a.sentBack++;
    if (s === "approved") {
      a.approved++;
      rounds.set(a.agent, [...(rounds.get(a.agent) ?? []), sends]);
    }
    if (r.tier === "skim" && (s === "approved" || s === "archived")) skimCleared++;
  }
  for (const a of agents.values()) {
    const list = rounds.get(a.agent);
    a.roundsToApprove = list?.length ? list.reduce((x, y) => x + y, 0) / list.length : null;
  }
  base.agents = [...agents.values()].sort((a, b) => a.agent.localeCompare(b.agent));
  base.attention = { skimCleared, minutesPerRun: MINUTES_PER_SKIM_RUN, minutes: skimCleared * MINUTES_PER_SKIM_RUN };
  return base;
}

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", ...headers } });

/** Checks ?workspace= and ?range= the same way for both routes; a Response when they're bad. */
function query(req: Request): { workspace: Workspace; range: TrendRange } | Response {
  const noStore = { "cache-control": "private, no-store" };
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" }, noStore);
  const params = new URL(req.url).searchParams;
  const workspace = params.get("workspace") ?? "demo";
  if (workspace !== "demo" && workspace !== "live") return json(400, { error: "bad_workspace" }, noStore);
  const range = parseRange(params.get("range"));
  if (range === null) return json(400, { error: "bad_range" }, noStore);
  return { workspace, range };
}

/**
 * GET /api/trends?workspace=demo|live&range=7|14: the trends everyone sees. In the demo, the morning's
 * rows with nobody's decisions; in the live workspace, its reviewer's (the only person who acts there).
 * No response depends on a cookie, so both are cached like the morning: the demo until its data changes
 * (tag `demo`), the live workspace for a minute (tag `live`).
 */
export async function handleTrends(req: Request, db: () => Promise<Db>): Promise<Response> {
  const q = query(req);
  if (q instanceof Response) return q;
  const actor: Actor | null = q.workspace === "live" ? { kind: "reviewer", id: REVIEWER_ID } : null;
  const body = await trends(await db(), q.workspace, q.range, actor);
  const cache = q.workspace === "demo"
    ? { "netlify-cdn-cache-control": "public, durable, s-maxage=3600, stale-while-revalidate=604800", "netlify-cache-tag": "demo" }
    : { "netlify-cdn-cache-control": "public, s-maxage=60", "netlify-cache-tag": "live" };
  return json(200, body, { "cache-control": "public, max-age=0, must-revalidate", ...cache });
}

/**
 * GET /api/mine/trends?workspace=demo&range=: the demo trends with this visitor's own answers, send-backs
 * and decisions counted. Never cached. A visitor with no cookie has no rows: `{ trends: null }`, without
 * waking the database. The live workspace's trends are already its reviewer's, so it answers null too.
 */
export async function handleMyTrends(req: Request, db: () => Promise<Db>): Promise<Response> {
  const q = query(req);
  const visitor = visitorOf(req);
  if (q instanceof Response) return q;
  const noStore = { "cache-control": "private, no-store" };
  if (q.workspace !== "demo" || !visitor) return json(200, { trends: null }, noStore);
  return json(200, { trends: await trends(await db(), "demo", q.range, { kind: "visitor", id: visitor }) }, noStore);
}
