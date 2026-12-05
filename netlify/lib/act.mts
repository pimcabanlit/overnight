// The act route (build plan, Phase 4, task 2; docs/architecture.md, Decisions and send-backs): a person
// answers a flag. Every answer is a row with who, when and the flag (whose rule it names); a changed
// answer is also a decision row (`answer_changed`) with the old and the new. "Fixed" is never typed by a
// person: only a send-back whose checks pass clears a flag (Phase 4, task 4). Every request body is
// checked before anything is written (data-dictionary.md, Validation rules), and every query is filtered
// by the workspace (REVIEW.md rule 5). Rate limited in netlify/functions/act.mts.
import { and, eq, inArray, lte } from "drizzle-orm";
import type { Db } from "./db.mts";
import { sanitize } from "./diff.mts";
import { UUID } from "./internal-key.mts";
import { ANSWER_WORD_MAX } from "./limits.mts";
import { answers, decisions, flags, runs, sessions } from "./schema.mts";
import { isReviewer, newVisitor, REVIEWER_ID, visitorOf, type Actor } from "./actors.mts";
import { WORKSPACES, type Workspace } from "./sent.mts";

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
  const notCleared = reached.filter((f) => f.clearedBy === null).map((f) => f.id);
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
const refuse = (status: number, code: string) => json(status, { error: code, message: ACT_MESSAGES[code] ?? "Overnight couldn't do that." });

/** A word on an answer: control characters out, one line, trimmed; null when empty; false when too long. */
export function cleanWord(value: unknown): string | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return false;
  const w = sanitize(value).replace(/\s+/g, " ").trim();
  if (w.length > ANSWER_WORD_MAX) return false;
  return w || null;
}

/**
 * POST /api/act with a JSON body { workspace, action: "answer", flagId, answer, word? }. Checked in this
 * order, writing nothing until all pass: the content type, the size, the JSON, the workspace, the action
 * and its fields; then who is acting (the live workspace needs the reviewer's session; a demo visitor
 * gets their cookie with the first answer).
 */
export async function handleAct(req: Request, db: () => Promise<Db>, now: Date = new Date()): Promise<Response> {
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
  if (body.action !== "answer") return refuse(400, "bad_action");
  if (typeof body.flagId !== "string" || !UUID.test(body.flagId)) return refuse(400, "bad_flag_id");
  if (body.answer === "fixed") return refuse(400, "fixed_by_send_back_only");
  if (typeof body.answer !== "string" || !(PERSON_ANSWERS as readonly string[]).includes(body.answer)) return refuse(400, "bad_answer");
  const word = cleanWord(body.word);
  if (word === false) return refuse(400, "bad_word");

  const d = await db();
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
  const result = await answerFlag(d, workspace as Workspace, actor, { flagId: body.flagId, answer: body.answer as Answer, word }, now);
  if (!result.ok) return refuse(result.code === "not_found" ? 404 : 409, result.code);
  // The cookie is set only once the answer is stored, so a refused request leaves no trace.
  return json(200, { answer: result.answer, open: result.open }, setCookie);
}

/**
 * GET /api/mine?workspace=&run=: the acting person's own answers on a run, and whether its flags are all
 * answered. Never cached. A demo visitor with no cookie has no rows, so the database isn't woken; in the
 * live workspace (read-only for everyone) it's the reviewer's answers, and whether this request is theirs.
 */
export async function handleMine(req: Request, db: () => Promise<Db>, now: Date = new Date()): Promise<Response> {
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
  const params = new URL(req.url).searchParams;
  const workspace = params.get("workspace") ?? "demo";
  const runId = params.get("run") ?? "";
  if (!(WORKSPACES as readonly string[]).includes(workspace)) return refuse(400, "bad_workspace");
  if (!UUID.test(runId)) return json(400, { error: "bad_run_id" });
  if (workspace === "demo") {
    const visitor = visitorOf(req);
    if (!visitor) return json(200, { canAct: true, answers: [], open: null });
    const d = await db();
    const actor: Actor = { kind: "visitor", id: visitor };
    const open = await openFlags(d, "demo", actor, runId);
    if (open === null) return json(404, { error: "not_found" });
    return json(200, { canAct: true, answers: await myAnswers(d, "demo", actor, runId), open });
  }
  const d = await db();
  const actor: Actor = { kind: "reviewer", id: REVIEWER_ID };
  const open = await openFlags(d, "live", actor, runId);
  if (open === null) return json(404, { error: "not_found" });
  return json(200, { canAct: await isReviewer(d, req, now), answers: await myAnswers(d, "live", actor, runId), open });
}
