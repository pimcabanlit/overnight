// Approve and archive (build plan, Phase 4, task 3; docs/architecture.md, Decisions and send-backs).
// Each is a decisions row with who, what, when and which session. An approval covers one session: when
// a later session arrives, it no longer counts and the card comes back (the collector reopens a live
// run; a demo visitor's approval of an older session simply stops counting). Approve is refused while a
// flag is open (the gate in act.mts). Nothing here merges, publishes or touches the run on Netlify.
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Actor } from "./actors.mts";
import { openFlags } from "./act.mts";
import { decisions, runs } from "./schema.mts";
import type { Workspace } from "./sent.mts";
export { standing } from "./standing.mts";

export type Decision = { id: string; runId: string; sessionId: string | null; action: string; createdAt: string; detail: unknown };

export type DecideResult =
  | { ok: true; decision: Decision }
  | { ok: false; code: "not_found" | "open_flags" | "not_reviewed"; open?: string[] };

export async function decide(db: Db, workspace: Workspace, actor: Actor, runId: string, action: "approve" | "archive", now: Date = new Date()): Promise<DecideResult> {
  const [run] = await db.select().from(runs).where(and(eq(runs.id, runId), eq(runs.workspaceId, workspace)));
  if (!run) return { ok: false, code: "not_found" };
  if (action === "approve") {
    // A run still working, or cancelled, has nothing reviewed to approve.
    if (!run.tier) return { ok: false, code: "not_reviewed" };
    const open = (await openFlags(db, workspace, actor, run.id)) ?? [];
    if (open.length) return { ok: false, code: "open_flags", open };
  }
  const row = await db.transaction(async (tx) => {
    const [d] = await tx
      .insert(decisions)
      .values({ workspaceId: workspace, runId: run.id, sessionId: run.latestSessionId, actorKind: actor.kind, actorId: actor.id, action, createdAt: now })
      .returning();
    // In the live workspace the reviewer's decision is the run's status; a demo visitor's stays theirs.
    if (actor.kind === "reviewer") {
      await tx.update(runs).set({ status: action === "approve" ? "approved" : "archived" }).where(and(eq(runs.id, run.id), eq(runs.workspaceId, workspace)));
    }
    return d!;
  });
  return { ok: true, decision: toDecision(row) };
}

const toDecision = (d: typeof decisions.$inferSelect): Decision => ({
  id: d.id, runId: d.runId, sessionId: d.sessionId, action: d.action, createdAt: d.createdAt.toISOString(), detail: d.detail,
});

/** One actor's decisions in a workspace (on some runs, or all), newest first, at most 500. */
export async function myDecisions(db: Db, workspace: Workspace, actor: Actor, runIds?: string[]): Promise<Decision[]> {
  const rows = await db
    .select()
    .from(decisions)
    .where(and(eq(decisions.workspaceId, workspace), eq(decisions.actorKind, actor.kind), eq(decisions.actorId, actor.id), runIds ? inArray(decisions.runId, runIds) : undefined))
    .orderBy(desc(decisions.createdAt))
    .limit(500);
  return rows.map(toDecision);
}

