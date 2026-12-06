// Send back (build plan, Phase 4, task 3; docs/architecture.md, Decisions and send-backs). A person's
// click sends their edited note for the flags they haven't answered or sent back before. In the demo
// workspace the recorded real follow-up session plays: no API call is ever made. In the live workspace
// only the signed-in reviewer can send back, only while SENDBACKS_ON is "true", inside the day's cap
// (CAP_SENDBACKS_PER_DAY, claimed with a conditional upsert before the call) and three rounds a run; then
// one createAgentRunnerSession call, never retried. A refusal by the API is stored with its code and
// shown in plain words; the slot it claimed is given back unless the API may have started the session.
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { AgentRunnersError, ERROR_MESSAGES, type AgentRunners } from "./agent-runners.mts";
import type { Actor } from "./actors.mts";
import type { Db } from "./db.mts";
import { sanitize } from "./diff.mts";
import { NOTE_MAX_CHARS, SENDBACKS_PER_RUN_MAX } from "./limits.mts";
import { checkFollowUp, type Checks } from "./converge.mts";
import { noteTargets } from "./note.mts";
import { decisions, diffs, runs, sendBacks, sessions, usageCounters } from "./schema.mts";
import type { Workspace } from "./sent.mts";

export const DEFAULT_CAP_SENDBACKS_PER_DAY = 2;

/** The plain message for each of send-back's own refusals (the API's are ERROR_MESSAGES). */
export const SENDBACK_MESSAGES: Record<string, string> = {
  not_done: "Only a finished run that has been reviewed can be sent back.",
  rounds_used: "Three rounds: step back and rethink the approach.",
  nothing_to_send: "Every flag is answered or already sent back, so there is nothing to send.",
  no_recording: "The demo has no recorded follow-up left for this run, so nothing played and nothing was sent.",
  sendbacks_off: "Real send-backs are off in this workspace, so nothing was sent.",
  daily_cap: "Today's send-backs are used up. Nothing was sent; try again tomorrow.",
};

/** A note as typed: control characters out (line breaks kept), trimmed; null when empty or too long. */
export function cleanNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const note = sanitize(value.replace(/\r\n?/g, "\n")).trim();
  return note.length >= 1 && note.length <= NOTE_MAX_CHARS ? note : null;
}

type Env = { get(name: string): string | undefined };
export type SendBackDeps = { env: Env; api: () => AgentRunners; now?: Date };

export type Played = { n: number; claim: string; added: number; removed: number; files: number };
export type SendBackDone = { id: string; round: number; state: "replayed" | "started"; flagIds: string[]; played: Played | null; checks: Checks | null };
export type SendBackResult =
  | { ok: true; sendBack: SendBackDone }
  | { ok: false; status: number; code: string; message: string };

const refuse = (status: number, code: string): SendBackResult => ({ ok: false, status, code, message: SENDBACK_MESSAGES[code] ?? ERROR_MESSAGES[code as keyof typeof ERROR_MESSAGES] ?? "Overnight couldn't send that back." });
/** The HTTP status for each API refusal: the run is busy or can't take one (409), a limit (429), or Netlify (502). */
const API_STATUS: Record<string, number> = { busy: 409, no_follow_up: 409, slots_full: 429, credits: 429, rate_limited: 429, not_found: 404 };

export function sendBacksCap(env: Env): number {
  const raw = env.get("CAP_SENDBACKS_PER_DAY");
  const n = raw === undefined || raw === "" ? DEFAULT_CAP_SENDBACKS_PER_DAY : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const LIVE_SLOT = "sendback:live";

/** Claims one of today's live send-backs, or false at the cap (one conditional upsert, so two clicks can't both pass). */
async function claimSlot(db: Db, cap: number, now: Date): Promise<boolean> {
  if (cap <= 0) return false;
  const rows = await db
    .insert(usageCounters)
    .values({ key: LIVE_SLOT, day: day(now), count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.key, usageCounters.day], set: { count: sql`${usageCounters.count} + 1` }, setWhere: sql`${usageCounters.count} < ${cap}` })
    .returning({ count: usageCounters.count });
  return rows.length > 0;
}

async function giveBackSlot(db: Db, now: Date) {
  await db
    .update(usageCounters)
    .set({ count: sql`greatest(${usageCounters.count} - 1, 0)` })
    .where(and(eq(usageCounters.key, LIVE_SLOT), eq(usageCounters.day, day(now))));
}

/** Today's live send-backs left. */
export async function slotsLeft(db: Db, env: Env, now: Date = new Date()): Promise<number> {
  const [row] = await db.select({ count: usageCounters.count }).from(usageCounters).where(and(eq(usageCounters.key, LIVE_SLOT), eq(usageCounters.day, day(now))));
  return Math.max(0, sendBacksCap(env) - (row?.count ?? 0));
}

/** Sends a note back for this person's open flags on a run (the act route has checked who they are). */
export async function sendBack(db: Db, workspace: Workspace, actor: Actor, input: { runId: string; note: string }, deps: SendBackDeps): Promise<SendBackResult> {
  const now = deps.now ?? new Date();
  const t = await noteTargets(db, workspace, actor, input.runId);
  if (!t) return refuse(404, "not_found");
  if (t.run.state !== "done" || !t.run.tier || !t.run.latestSessionId) return refuse(409, "not_done");
  if (t.rounds >= SENDBACKS_PER_RUN_MAX) return refuse(409, "rounds_used");
  if (t.flags.length === 0) return refuse(409, "nothing_to_send");
  const flagIds = t.flags.map((f) => f.id);
  const round = t.rounds + 1;
  const record = (state: "replayed" | "started" | "refused", extra: { netlifySessionId?: string | null; refusalCode?: string | null; checks?: Checks | null } = {}) =>
    db.transaction(async (tx) => {
      const [d] = await tx
        .insert(decisions)
        .values({ workspaceId: workspace, runId: t.run.id, sessionId: t.run.latestSessionId, actorKind: actor.kind, actorId: actor.id, action: "send_back", createdAt: now, detail: { note: input.note, round, state, refusalCode: extra.refusalCode ?? null } })
        .returning({ id: decisions.id });
      const [s] = await tx
        .insert(sendBacks)
        .values({ runId: t.run.id, decisionId: d!.id, round, note: input.note, flagIds, state, netlifySessionId: extra.netlifySessionId ?? null, refusalCode: extra.refusalCode ?? null, checks: extra.checks ?? null })
        .returning({ id: sendBacks.id });
      if (state === "started") {
        await tx.update(runs).set({ sendBacks: sql`${runs.sendBacks} + 1` }).where(and(eq(runs.id, t.run.id), eq(runs.workspaceId, workspace)));
      }
      return s!.id;
    });

  if (workspace === "demo") {
    // The recorded follow-ups after the session this person has reached, in order: round N plays the Nth.
    const recorded = await db
      .select({ session: sessions, files: diffs.files })
      .from(sessions)
      .leftJoin(diffs, eq(diffs.id, sessions.diffId))
      .where(and(eq(sessions.runId, t.run.id), eq(sessions.recorded, true), gt(sessions.n, t.latestN)))
      .orderBy(asc(sessions.n));
    const play = recorded[t.rounds];
    if (!play) return refuse(409, "no_recording");
    // The recording is reviewed on its own diff, against the flags this visitor sent it for.
    const checks = await checkFollowUp(db, t.run.id, play.session.id, flagIds);
    const id = await record("replayed", { checks });
    const files = play.files ?? [];
    return {
      ok: true,
      sendBack: {
        id, round, state: "replayed", flagIds, checks,
        played: { n: play.session.n, claim: play.session.claim, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0), files: files.length },
      },
    };
  }

  if (deps.env.get("SENDBACKS_ON") !== "true") return refuse(409, "sendbacks_off");
  if (!(await claimSlot(db, sendBacksCap(deps.env), now))) return refuse(429, "daily_cap");
  try {
    const session = await deps.api().startSession(t.run.netlifyRunId, input.note);
    const sessionId = typeof session?.id === "string" && session.id ? sanitize(session.id).slice(0, 100) : null;
    const id = await record("started", { netlifySessionId: sessionId });
    return { ok: true, sendBack: { id, round, state: "started", flagIds, played: null, checks: null } };
  } catch (error) {
    if (!(error instanceof AgentRunnersError)) throw error;
    // A timeout or a lost connection may have started the session, so its slot stays used.
    if (error.code !== "timeout" && error.code !== "network") await giveBackSlot(db, now);
    await record("refused", { refusalCode: error.code });
    return { ok: false, status: API_STATUS[error.code] ?? 502, code: error.code, message: ERROR_MESSAGES[error.code] };
  }
}
