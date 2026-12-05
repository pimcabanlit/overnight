// The ai route (build plan, Phase 4, task 3; docs/architecture.md, The AI Gateway calls): POST
// /api/ai/note drafts the note for a person's next send-back on a run (netlify/lib/note.mts). Inside the
// day's credit budget (the gateway module), the per-person cap (CAP_NOTES_PER_VISITOR_PER_DAY; cache hits
// don't count) and the function's rate limit; past any of them the note is drafted from the rules alone.
// Nothing is sent to the agent here: the person edits the note and presses Send back (the act route).
import type { Db } from "./db.mts";
import { isReviewer, newVisitor, REVIEWER_ID, visitorOf, type Actor } from "./actors.mts";
import type { Gateway } from "./gateway.mts";
import { UUID } from "./internal-key.mts";
import { draftNote } from "./note.mts";
import { WORKSPACES, type Workspace } from "./sent.mts";

export const DEFAULT_CAP_NOTES_PER_VISITOR_PER_DAY = 5;
const BODY_MAX_BYTES = 1024;

export const AI_MESSAGES: Record<string, string> = {
  bad_content_type: "Overnight expected JSON.",
  too_large: "That request is too large.",
  bad_json: "Overnight couldn't read that request.",
  bad_workspace: "There's no such workspace.",
  bad_run_id: "That run doesn't exist here.",
  not_found: "That run doesn't exist here.",
  sign_in: "Only the signed-in reviewer can act in the live workspace.",
  not_reviewed: "Only a finished run that has been reviewed can be sent back.",
  nothing_to_send: "Every flag is answered or already sent back, so there is nothing to send.",
  rounds_used: "Three rounds: step back and rethink the approach.",
};

type Env = { get(name: string): string | undefined };
export type AiDeps = { db: () => Promise<Db>; env: Env; gateway: (db: Db) => Gateway | null; now?: Date };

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
const refuse = (status: number, code: string) => json(status, { error: code, message: AI_MESSAGES[code] ?? "Overnight couldn't draft that note." });

export function notesCap(env: Env): number {
  const raw = env.get("CAP_NOTES_PER_VISITOR_PER_DAY");
  const n = raw === undefined || raw === "" ? DEFAULT_CAP_NOTES_PER_VISITOR_PER_DAY : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** POST /api/ai/note with { workspace, runId }: the drafted note, its source, and the flags and lines it cites. */
export async function handleNote(req: Request, deps: AiDeps): Promise<Response> {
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
  if (typeof body.workspace !== "string" || !(WORKSPACES as readonly string[]).includes(body.workspace)) return refuse(400, "bad_workspace");
  if (typeof body.runId !== "string" || !UUID.test(body.runId)) return refuse(400, "bad_run_id");
  const workspace = body.workspace as Workspace;

  const d = await deps.db();
  let actor: Actor;
  let setCookie: string | undefined;
  if (workspace === "live") {
    if (!(await isReviewer(d, req, now))) return refuse(401, "sign_in");
    actor = { kind: "reviewer", id: REVIEWER_ID };
  } else {
    const known = visitorOf(req);
    if (known) actor = { kind: "visitor", id: known };
    else {
      // The per-person cap counts against this ID, so a draft gives a new visitor their cookie.
      const fresh = newVisitor();
      actor = { kind: "visitor", id: fresh.id };
      setCookie = fresh.setCookie;
    }
  }
  const result = await draftNote(d, deps.gateway(d), workspace, actor, body.runId, { capPerDay: notesCap(deps.env), now });
  if (!result.ok) return refuse(result.code === "not_found" ? 404 : 409, result.code);
  return json(200, { note: result.note }, setCookie);
}
