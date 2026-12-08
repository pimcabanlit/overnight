// The act route (build plan, Phase 4, tasks 2 and 3; docs/architecture.md, Decisions and send-backs): a
// person answers a flag, approves or archives a run, sends one back, and the reviewer signs in or out of
// the live workspace. Every answer is a row with who, when and the flag (whose rule it names); a changed
// answer is also a decision row (`answer_changed`) with the old and the new. "Fixed" is never typed by a
// person: only a send-back whose checks pass clears a flag (Phase 4, task 4). Every request body is
// checked before anything is written (data-dictionary.md, Validation rules), and every query is filtered
// by the workspace (REVIEW.md rule 5). Rate limited in netlify/functions/act.mts.
import { and, eq, inArray, lte } from "drizzle-orm";
import type { Db } from "./db.mts";
import { sanitize } from "./diff.mts";
import { UUID } from "./internal-key.mts";
import { ANSWER_WORD_MAX, NOTE_MAX_CHARS } from "./limits.mts";
import { answers, decisions, flags, runs, sessions } from "./schema.mts";
import { forgetVisitor, isReviewer, newVisitor, REVIEWER_ID, visitorOf, type Actor } from "./actors.mts";
import type { AgentRunners } from "./agent-runners.mts";
import { decide, myDecisions } from "./decide.mts";
import { mySendBacks } from "./note.mts";
import type { Checks } from "./converge.mts";
import { PASSPHRASE_MAX_CHARS, signIn, signOut } from "./reviewer.mts";
import { cleanNote, SENDBACK_MESSAGES, sendBack, slotsLeft } from "./sendback.mts";
import { WORKSPACES, type Workspace } from "./sent.mts";
import { cleanSavedNote, saveNote, SAVED_NOTE_MAX_CHARS } from "./team-rules.mts";

export const ACTIONS = ["answer", "approve", "archive", "send_back", "sign_in", "sign_out", "start_over"] as const;

export const ANSWERS = ["fixed", "wrong", "intentional", "doesnt_matter"] as const;
/** The answers a person can give; "fixed" comes only from a send-back's checks. */
export const PERSON_ANSWERS = ["wrong", "intentional", "doesnt_matter"] as const;
export type Answer = (typeof ANSWERS)[number];
export const BODY_MAX_BYTES = 8 * 1024;

/** The plain message the page shows for each refusal code. */
export const ACT_MESSAGES: Record<string, string> = {
  bad_content_type: "Overnight expected JSON.",
  too_large: "That request is too large.",
  bad_json: "Overnight couldn't read that request.",
  bad_workspace: "There's no such workspace.",
  bad_action: "Overnight doesn't know that action.",
  bad_flag_id: "That flag doesn't exist here.",
  bad_answer: "Answer with Wrong, Intentional or Doesn't matter.",
  fixed_by_send_back_only: "Only a send-back whose checks pass can mark a flag fixed.",
  bad_word: `A word on an answer is at most ${ANSWER_WORD_MAX} characters.`,
  not_found: "That flag doesn't exist here.",
  flag_cleared: "A send-back already fixed this flag.",
  sign_in: "Only the signed-in reviewer can act in the live workspace.",
  bad_run_id: "That run doesn't exist here.",
  run_not_found: "That run doesn't exist here.",
  bad_note: `A note is 1 to ${NOTE_MAX_CHARS} characters.`,
  bad_saved_note: `A reason to save is one line of 1 to ${SAVED_NOTE_MAX_CHARS} characters.`,
  bad_passphrase: "Type the passphrase.",
  live_only: "Signing in is for the live workspace.",
  demo_only: "Starting over is for the demo workspace.",
  open_flags: "Answer every flag before approving.",
  not_reviewed: "Only a reviewed run can be approved.",
  sign_in_off: "Sign-in is off: no passphrase is set for this site.",
  sign_in_locked: "Too many wrong tries. Sign-in is locked for 10 minutes.",
  wrong_passphrase: "That passphrase isn't right.",
  ...SENDBACK_MESSAGES,
};

/** The flags of a run that its latest session has reached (a demo run's recorded send-back is played, not reached). */
async function reachedFlags(db: Db, workspace: Workspace, runId: string) {
  const [run] = await db
    .select({ id: runs.id, latest: sessions.n })
    .from(runs)
    .leftJoin(sessions, eq(sessions.id, runs.latestSessionId))
    .where(and(eq(runs.id, runId), eq(runs.workspaceId, workspace)));
  if (!run) return null;
  return db
    .select({ flag: flags })
    .from(flags)
    .innerJoin(sessions, eq(sessions.id, flags.sessionId))
    .where(and(eq(flags.runId, run.id), lte(sessions.n, run.latest ?? 0)))
    .then((rows) => rows.map((r) => r.flag));
}

/**
 * The approval gate (look-and-feel.md, Rule 4): a run can be approved only when every flag it has
 * reached is cleared by a send-back or answered by this actor. Returns the open flags, or null when the
 * run isn't in this workspace.
 */
export async function openFlags(db: Db, workspace: Workspace, actor: Actor, runId: string): Promise<string[] | null> {
  const reached = await reachedFlags(db, workspace, runId);
  if (!reached) return null;
  // A demo visitor's replayed send-back whose checks passed clears its flags for them alone.
  const mine = await mySendBacks(db, workspace, actor, runId);
  const clearedForMe = new Set(mine.filter((s) => (s.checks as Checks | null)?.passed).flatMap((s) => s.flagIds));
  const notCleared = reached.filter((f) => f.clearedBy === null && !clearedForMe.has(f.id)).map((f) => f.id);
  if (notCleared.length === 0) return [];
  const answered = await db
    .select({ flagId: answers.flagId })
    .from(answers)
    .where(and(inArray(answers.flagId, notCleared), eq(answers.workspaceId, workspace), eq(answers.actorKind, actor.kind), eq(answers.actorId, actor.id)));
  const done = new Set(answered.map((a) => a.flagId));
  return notCleared.filter((id) => !done.has(id));
}

export type MyAnswer = { flagId: string; ruleId: string; answer: Answer; word: string | null; createdAt: string };

/** One actor's answers on one run's flags. */
export async function myAnswers(db: Db, workspace: Workspace, actor: Actor, runId: string): Promise<MyAnswer[]> {
  const rows = await db
    .select({ a: answers, ruleId: flags.ruleId })
    .from(answers)
    .innerJoin(flags, eq(flags.id, answers.flagId))
    .innerJoin(runs, eq(runs.id, flags.runId))
    .where(and(eq(runs.id, runId), eq(runs.workspaceId, workspace), eq(answers.workspaceId, workspace), eq(answers.actorKind, actor.kind), eq(answers.actorId, actor.id)));
  return rows.map(({ a, ruleId }) => ({ flagId: a.flagId, ruleId, answer: a.answer as Answer, word: a.word, createdAt: a.createdAt.toISOString() }));
}

/** Stores an answer (replacing this actor's earlier one, and recording the change as a decision). */
export async function answerFlag(
  db: Db,
  workspace: Workspace,
  actor: Actor,
  input: { flagId: string; answer: Answer; word: string | null },
  now: Date = new Date(),
): Promise<{ ok: true; answer: MyAnswer; open: string[] } | { ok: false; code: "not_found" | "flag_cleared" }> {
  const [row] = await db
    .select({ flag: flags, runId: runs.id, sessionId: runs.latestSessionId })
    .from(flags)
    .innerJoin(runs, eq(runs.id, flags.runId))
    .where(and(eq(flags.id, input.flagId), eq(runs.workspaceId, workspace)));
  if (!row) return { ok: false, code: "not_found" };
  const reached = await reachedFlags(db, workspace, row.runId);
  if (!reached?.some((f) => f.id === row.flag.id)) return { ok: false, code: "not_found" };
  if (row.flag.clearedBy !== null) return { ok: false, code: "flag_cleared" };

  await db.transaction(async (tx) => {
    const [before] = await tx
      .select({ answer: answers.answer, word: answers.word })
      .from(answers)
      .where(and(eq(answers.flagId, row.flag.id), eq(answers.actorKind, actor.kind), eq(answers.actorId, actor.id)));
    await tx
      .insert(answers)
      .values({ flagId: row.flag.id, workspaceId: workspace, actorKind: actor.kind, actorId: actor.id, answer: input.answer, word: input.word, createdAt: now })
      .onConflictDoUpdate({ target: [answers.flagId, answers.actorKind, answers.actorId], set: { answer: input.answer, word: input.word, createdAt: now } });
    if (before && (before.answer !== input.answer || before.word !== input.word)) {
      await tx.insert(decisions).values({
        workspaceId: workspace, runId: row.runId, sessionId: row.sessionId, actorKind: actor.kind, actorId: actor.id, action: "answer_changed", createdAt: now,
        detail: { flagId: row.flag.id, ruleId: row.flag.ruleId, from: { answer: before.answer, word: before.word }, to: { answer: input.answer, word: input.word } },
      });
    }
  });
  const open = (await openFlags(db, workspace, actor, row.runId)) ?? [];
  return { ok: true, answer: { flagId: row.flag.id, ruleId: row.flag.ruleId, answer: input.answer, word: input.word, createdAt: now.toISOString() }, open };
}

const json = (status: number, body: unknown, setCookie?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      ...(setCookie ? { "set-cookie": setCookie } : {}),
    },
  });
const refuse = (status: number, code: string, extra: Record<string, unknown> = {}, setCookie?: string) =>
  json(status, { error: code, message: ACT_MESSAGES[code] ?? "Overnight couldn't do that.", ...extra }, setCookie);

/** A word on an answer: control characters out, one line, trimmed; null when empty; false when too long. */
export function cleanWord(value: unknown): string | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return false;
  const w = sanitize(value).replace(/\s+/g, " ").trim();
  if (w.length > ANSWER_WORD_MAX) return false;
  return w || null;
}

type Env = { get(name: string): string | undefined };
export type ActDeps = { db: () => Promise<Db>; env: Env; api: () => AgentRunners; now?: Date };

/**
 * POST /api/act with a JSON body { workspace, action, ... }. Checked in this order, writing nothing until
 * all pass: the content type, the size, the JSON, the workspace, the action and its fields; then who is
 * acting (the live workspace needs the reviewer's session; a demo visitor gets their cookie with their
 * first stored action). The actions:
 * - answer: { flagId, answer, word? }
 * - approve, archive: { runId }
 * - send_back: { runId, note, saveNote? }
 * - sign_in: { passphrase } and sign_out, in the live workspace only.
 * - start_over, in the demo workspace only: expires the visitor's cookie, reading and writing nothing.
 */
export async function handleAct(req: Request, deps: ActDeps): Promise<Response> {
  const now = deps.now ?? new Date();
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return refuse(415, "bad_content_type");
  const text = await req.text();
  if (Buffer.byteLength(text) > BODY_MAX_BYTES) return refuse(413, "too_large");
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return refuse(400, "bad_json");
    body = parsed as Record<string, unknown>;
  } catch {
    return refuse(400, "bad_json");
  }
  const workspace = body.workspace;
  if (typeof workspace !== "string" || !(WORKSPACES as readonly string[]).includes(workspace)) return refuse(400, "bad_workspace");
  const action = body.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return refuse(400, "bad_action");

  // Each action's fields, checked before the database is touched.
  let word: string | null = null;
  let note: string | null = null;
  let toSave: string | null = null;
  if (action === "answer") {
    if (typeof body.flagId !== "string" || !UUID.test(body.flagId)) return refuse(400, "bad_flag_id");
    if (body.answer === "fixed") return refuse(400, "fixed_by_send_back_only");
    if (typeof body.answer !== "string" || !(PERSON_ANSWERS as readonly string[]).includes(body.answer)) return refuse(400, "bad_answer");
    const w = cleanWord(body.word);
    if (w === false) return refuse(400, "bad_word");
    word = w;
  } else if (action === "approve" || action === "archive" || action === "send_back") {
    if (typeof body.runId !== "string" || !UUID.test(body.runId)) return refuse(400, "bad_run_id");
    if (action === "send_back") {
      note = cleanNote(body.note);
      if (note === null) return refuse(400, "bad_note");
      // Optional: a reason to save as this person's note on the site, riding along with their next notes.
      if (body.saveNote !== undefined && body.saveNote !== null && body.saveNote !== "") {
        toSave = cleanSavedNote(body.saveNote);
        if (toSave === null) return refuse(400, "bad_saved_note");
      }
    }
  } else if (action === "start_over") {
    if (workspace !== "demo") return refuse(400, "demo_only");
    return json(200, { startedOver: true }, forgetVisitor());
  } else {
    if (workspace !== "live") return refuse(400, "live_only");
    if (action === "sign_in" && (typeof body.passphrase !== "string" || !body.passphrase || body.passphrase.length > PASSPHRASE_MAX_CHARS)) return refuse(400, "bad_passphrase");
  }

  const d = await deps.db();
  if (action === "sign_in") {
    const result = await signIn(d, body.passphrase as string, deps.env.get("OVERNIGHT_REVIEWER_PASSPHRASE") || undefined, now);
    if (!result.ok) return refuse(result.code === "sign_in_off" ? 403 : result.code === "sign_in_locked" ? 429 : 401, result.code);
    return json(200, { signedIn: true }, result.setCookie);
  }
  if (action === "sign_out") return json(200, { signedIn: false }, await signOut(d, req));

  let actor: Actor;
  let setCookie: string | undefined;
  if (workspace === "live") {
    if (!(await isReviewer(d, req, now))) return refuse(401, "sign_in");
    actor = { kind: "reviewer", id: REVIEWER_ID };
  } else {
    const known = visitorOf(req);
    if (known) actor = { kind: "visitor", id: known };
    else {
      const fresh = newVisitor();
      actor = { kind: "visitor", id: fresh.id };
      setCookie = fresh.setCookie;
    }
  }
  const ws = workspace as Workspace;
  // The visitor's cookie is set only once something of theirs is stored, so a refused request leaves no trace.
  if (action === "answer") {
    const result = await answerFlag(d, ws, actor, { flagId: body.flagId as string, answer: body.answer as Answer, word }, now);
    if (!result.ok) return refuse(result.code === "not_found" ? 404 : 409, result.code);
    return json(200, { answer: result.answer, open: result.open }, setCookie);
  }
  if (action === "approve" || action === "archive") {
    const result = await decide(d, ws, actor, body.runId as string, action, now);
    if (!result.ok) return refuse(result.code === "not_found" ? 404 : 409, result.code === "not_found" ? "run_not_found" : result.code, result.open ? { open: result.open } : {});
    return json(200, { decision: result.decision }, setCookie);
  }
  const result = await sendBack(d, ws, actor, { runId: body.runId as string, note: note! }, { env: deps.env, api: deps.api, now });
  if (!result.ok) {
    // An API refusal is stored (the person's send-back, refused), so a new visitor keeps their cookie with it.
    const stored = result.status !== 404 && !(result.code in SENDBACK_MESSAGES);
    return refuse(result.status, result.code === "not_found" ? "run_not_found" : result.code, { message: result.message }, stored ? setCookie : undefined);
  }
  if (toSave) {
    // Saved only with a send-back that was made (played or started), on the run's own site.
    const [run] = await d.select({ siteId: runs.siteId }).from(runs).where(and(eq(runs.id, body.runId as string), eq(runs.workspaceId, ws)));
    if (run) await saveNote(d, ws, actor, run.siteId, toSave, result.sendBack.id, now);
  }
  return json(200, { sendBack: result.sendBack, saved: toSave }, setCookie);
}

export type MySendBack = { id: string; round: number; state: string; refusalCode: string | null; note: string; flagIds: string[]; checks: Checks | null; createdAt: string };

/** The acting person's own rows on one run (or, with no run, their decisions in the workspace). */
async function mine(d: Db, workspace: Workspace, actor: Actor, runId: string | null) {
  if (runId === null) return { decisions: await myDecisions(d, workspace, actor) };
  const open = await openFlags(d, workspace, actor, runId);
  if (open === null) return null;
  const sent = await mySendBacks(d, workspace, actor, runId);
  return {
    answers: await myAnswers(d, workspace, actor, runId),
    open,
    decisions: await myDecisions(d, workspace, actor, [runId]),
    sendBacks: sent.map((s): MySendBack => ({ id: s.id, round: s.round, state: s.state, refusalCode: s.refusalCode, note: s.note, flagIds: s.flagIds, checks: (s.checks as Checks | null) ?? null, createdAt: s.createdAt.toISOString() })),
  };
}

/**
 * GET /api/mine?workspace=&run=: the acting person's own answers, decisions and send-backs on a run, and
 * whether its flags are all answered; with no run, their decisions in the workspace (the morning counts
 * what they cleared). Never cached. A demo visitor with no cookie has no rows, so the database isn't
 * woken. The live workspace is read-only for everyone: it shows the reviewer's rows, whether this request
 * is theirs, and (to them) whether real send-backs are on and how many are left today.
 */
export async function handleMine(req: Request, deps: { db: () => Promise<Db>; env: Env; now?: Date }): Promise<Response> {
  const now = deps.now ?? new Date();
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
  const params = new URL(req.url).searchParams;
  const workspace = params.get("workspace") ?? "demo";
  const runParam = params.get("run");
  if (!(WORKSPACES as readonly string[]).includes(workspace)) return refuse(400, "bad_workspace");
  if (runParam !== null && !UUID.test(runParam)) return json(400, { error: "bad_run_id" });
  if (workspace === "demo") {
    const visitor = visitorOf(req);
    if (!visitor) return json(200, { canAct: true, answers: [], open: null, decisions: [], sendBacks: [] });
    const rows = await mine(await deps.db(), "demo", { kind: "visitor", id: visitor }, runParam);
    if (!rows) return json(404, { error: "not_found" });
    return json(200, { canAct: true, ...rows });
  }
  const d = await deps.db();
  const canAct = await isReviewer(d, req, now);
  const rows = await mine(d, "live", { kind: "reviewer", id: REVIEWER_ID }, runParam);
  if (!rows) return json(404, { error: "not_found" });
  const live = canAct ? { sendBacksOn: deps.env.get("SENDBACKS_ON") === "true", sendBacksLeft: await slotsLeft(d, deps.env, now) } : {};
  return json(200, { canAct, ...rows, ...live });
}
