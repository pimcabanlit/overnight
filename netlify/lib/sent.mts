// "What we sent" (build plan, Phase 3, task 4; docs/architecture.md, Pages): every AI Gateway call for a
// run, with exactly what it carried, and the run's review stamp. Read-only, and every query is filtered
// by the workspace named (REVIEW.md rule 5). A summary or audit reused from the cache was paid for by
// another run: its call is listed (marked shared) only when that run is in the same workspace.
import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Sent } from "./gateway.mts";
import { UUID } from "./internal-key.mts";
import { gatewayCalls, runs } from "./schema.mts";
import type { ReviewStamp } from "./stamp.mts";

export const WORKSPACES = ["demo", "live"] as const;
export type Workspace = (typeof WORKSPACES)[number];
/** Calls listed on the morning's "what we sent", newest first. */
export const MORNING_CALLS_MAX = 100;

export type SentCall = {
  id: string;
  runId: string | null;
  purpose: string;
  provider: string;
  model: string;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
  credits: number | null;
  ms: number | null;
  outcome: string;
  createdAt: string;
  /** Made for another run with the same diff, and reused from the cache by this one. */
  shared: boolean;
  sent: Sent;
};

type CallRow = typeof gatewayCalls.$inferSelect;
function toCall(c: CallRow, shared: boolean, withText: boolean): SentCall {
  const sent = (c.sent ?? {}) as Sent;
  return {
    id: c.id,
    runId: c.runId,
    purpose: c.purpose,
    provider: c.provider,
    model: c.model,
    promptVersion: c.promptVersion,
    inputTokens: c.inputTokens,
    outputTokens: c.outputTokens,
    credits: c.credits === null ? null : Number(c.credits),
    ms: c.ms,
    outcome: c.outcome,
    createdAt: c.createdAt.toISOString(),
    shared,
    // A visitor's "try your own diff" call is listed for its cost only: never its text, its diff's hash
    // or its file names, which are what that visitor pasted, on a public and cached page.
    sent: c.purpose === "try" ? { promptVersion: sent.promptVersion, refused: sent.refused } : withText ? sent : { ...sent, user: undefined },
  };
}

export type RunSent = { run: { id: string; title: string; state: string; tier: string | null }; stamp: ReviewStamp | null; calls: SentCall[] };

/** One run's calls (oldest first) and its stamp, or null when the run isn't in this workspace. */
export async function runSent(db: Db, workspaceId: Workspace, runId: string): Promise<RunSent | null> {
  const [run] = await db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.workspaceId, workspaceId)));
  if (!run) return null;
  const stamp = (run.reviewStamp ?? null) as ReviewStamp | null;
  const reused = [stamp?.summary?.callId, stamp?.audit?.callId].filter((id): id is string => !!id);
  const rows = await db
    .select()
    .from(gatewayCalls)
    .where(and(eq(gatewayCalls.workspaceId, workspaceId), reused.length ? or(eq(gatewayCalls.runId, run.id), inArray(gatewayCalls.id, reused)) : eq(gatewayCalls.runId, run.id)))
    .orderBy(gatewayCalls.createdAt);
  return {
    run: { id: run.id, title: run.title, state: run.state, tier: run.tier },
    stamp,
    calls: rows.map((c) => toCall(c, c.runId !== run.id, true)),
  };
}

/** The workspace's latest calls, without their text (each run's page has it). */
export async function morningSent(db: Db, workspaceId: Workspace): Promise<{ calls: (SentCall & { runTitle: string | null })[] }> {
  const rows = await db
    .select({ call: gatewayCalls, runTitle: runs.title })
    .from(gatewayCalls)
    .leftJoin(runs, and(eq(runs.id, gatewayCalls.runId), eq(runs.workspaceId, workspaceId)))
    .where(eq(gatewayCalls.workspaceId, workspaceId))
    .orderBy(desc(gatewayCalls.createdAt))
    .limit(MORNING_CALLS_MAX);
  return { calls: rows.map((r) => ({ ...toCall(r.call, false, false), runTitle: r.runTitle })) };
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
 * GET /api/runs/:id/sent?workspace=demo|live and GET /api/sent?workspace=demo|live. A bad workspace or
 * run ID is 400; a run that isn't in the workspace is 404, so another workspace's runs can't be probed.
 * The demo is cached on the CDN until its data changes (the deploy, or a purge of the `demo` tag); the
 * live workspace for a minute.
 */
export async function handleSent(req: Request, runId: string | undefined, db: () => Promise<Db>): Promise<Response> {
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" }, null);
  const workspace = new URL(req.url).searchParams.get("workspace") ?? "demo";
  if (!(WORKSPACES as readonly string[]).includes(workspace)) return json(400, { error: "bad_workspace" }, null);
  if (runId !== undefined && !UUID.test(runId)) return json(400, { error: "bad_run_id" }, null);
  const cache = workspace === "demo" ? "public, durable, s-maxage=3600, stale-while-revalidate=604800|demo" : "public, s-maxage=60|live";
  const d = await db();
  if (runId === undefined) return json(200, await morningSent(d, workspace as Workspace), cache);
  const body = await runSent(d, workspace as Workspace, runId);
  return body ? json(200, body, cache) : json(404, { error: "not_found" }, null);
}
