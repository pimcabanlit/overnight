// The drafted send-back note (build plan, Phase 4, task 3; docs/architecture.md, The AI Gateway calls
// and Decisions and send-backs). The note asks the agent to fix what this person hasn't answered and
// hasn't sent back before: the run's reached flags that are not cleared, grouped by rule into classes of
// problem, so the agent fixes every instance. The writer model words it (prompts/note.md), once per
// session, set of flags and prompt version (the notes table is the cache); the app adds every class's
// file and line references itself, so each item cites its lines whatever the model writes. With no
// gateway, past the per-person cap, or when the answer doesn't check out, the note is drafted from the
// rules alone, at no cost. Files a model may not see (excluded paths and lock files) are never named to
// it, nor their flags' reasons. The person edits the note before anything is sent.
import { createHash } from "node:crypto";
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Actor } from "./actors.mts";
import { globMatcher, isLockFile, sanitize } from "./diff.mts";
import { jsonObject, type Gateway } from "./gateway.mts";
import { NOTE_MAX_CHARS, NOTE_MAX_OUTPUT_TOKENS, SENDBACKS_PER_RUN_MAX } from "./limits.mts";
import { fill, quoteData } from "./model-input.mts";
import { prompt } from "./prompts.mts";
import { RULES } from "./scanner/index.mts";
import { answers, audits, decisions, diffs, flags, notes, runs, sendBacks, sessions, sites, usageCounters } from "./schema.mts";
import type { ReviewStamp } from "./stamp.mts";
import type { Workspace } from "./sent.mts";
import { mySavedNotes } from "./team-rules.mts";
import type { NoteWhy } from "./note-messages.mts";

/** What each rule asks the agent to do, in plain words: the rules-only draft, and the model's starting point. */
export const RULE_ASKS: Record<string, string> = {
  "test-deleted": "Put back every test the change removed, or say why each one should go.",
  "test-skipped": "Turn every skipped or focused test back on, and fix what made it fail instead of skipping it.",
  "auth-path": "Undo every change to sign-in, sessions and permissions that the task didn't ask for, and keep their values as they were.",
  "payments-path": "Undo every change to payment code that the task didn't ask for.",
  migration: "Remove every database migration the task didn't need, or make each one reversible and say why it is needed.",
  ci: "Undo every change to the CI configuration that the task didn't ask for.",
  dependency: "Remove every dependency the task didn't need, or say why each one is needed.",
  "lock-file": "Put the lock file back, or change it only together with package.json.",
  secret: "Take every secret out of the code and read it from an environment variable instead.",
  "rules-file": "Leave the review rules file as it was: a change must not edit how it is reviewed.",
  "debug-left": "Remove every debugging statement the change left in.",
  "todo-added": "Finish or remove every TODO the change added.",
  "large-change": "Split the change into smaller steps, each doing only what the task asked for.",
};
/** Classes come in the scanner's own order (tests first), after those that need a person. */
const RULE_ORDER = RULES.map((r) => r.id);
const ASK_FALLBACK = "Look again at what this finding points to and fix every instance of it.";
const RULES_OPENING = "Before this change can be approved, please fix the following, everywhere it occurs.";
/** References cited per class, at most; the rest are counted. */
const REFS_PER_CLASS_MAX = 6;
const OPENING_MAX_CHARS = 200;
const ITEM_MAX_CHARS = 300;
/** The notes already sent on this run that the model is shown, and each one's length, at most. */
const SENT_NOTES_MAX = 3;

type FlagRow = typeof flags.$inferSelect;
export type NoteClass = { ruleId: string; severity: string; flags: FlagRow[] };
export type NoteRef = { file: string; start: number | null; end: number | null; side: string };
export type Note = {
  text: string;
  /** "ai": worded by the writer model (or its cache); "rules": drafted from the rules alone. */
  source: "ai" | "rules";
  /** Why a rules-only draft: no gateway set, this person's daily cap, today's AI budget spent, or the model's answer didn't check out. */
  why: NoteWhy | null;
  flagIds: string[];
  classes: { ruleId: string; refs: NoteRef[] }[];
  /** The round this note would be (1 to 3). */
  round: number;
  /** The team's notes that ride along at the end: the rules file's, then this person's saved ones (Phase 5, task 2). */
  teamNotes: string[];
};

export type Targets = {
  run: typeof runs.$inferSelect;
  latestN: number;
  /** Flags to send back for: reached, not cleared, not answered by this person, not in their earlier send-backs. */
  flags: FlagRow[];
  /** The notes this person already sent on this run, oldest first. */
  sent: string[];
  /** Send-backs this person has made on this run (live: the run's own count). */
  rounds: number;
};

/** What a send-back by this person on this run would be about, or null when the run isn't in the workspace. */
export async function noteTargets(db: Db, workspace: Workspace, actor: Actor, runId: string): Promise<Targets | null> {
  const [row] = await db
    .select({ run: runs, latestN: sessions.n })
    .from(runs)
    .leftJoin(sessions, eq(sessions.id, runs.latestSessionId))
    .where(and(eq(runs.id, runId), eq(runs.workspaceId, workspace)));
  if (!row) return null;
  const latestN = row.latestN ?? 0;
  const reached = (
    await db
      .select({ flag: flags })
      .from(flags)
      .innerJoin(sessions, eq(sessions.id, flags.sessionId))
      .where(and(eq(flags.runId, row.run.id), lte(sessions.n, latestN)))
  ).map((r) => r.flag);
  // A refused send-back sent nothing, so its flags and note still count as not sent.
  const mine = (await mySendBacks(db, workspace, actor, row.run.id)).filter((s) => s.state !== "refused");
  const ids = reached.filter((f) => f.clearedBy === null).map((f) => f.id);
  const answered = ids.length
    ? new Set(
        (
          await db
            .select({ flagId: answers.flagId })
            .from(answers)
            .where(and(inArray(answers.flagId, ids), eq(answers.workspaceId, workspace), eq(answers.actorKind, actor.kind), eq(answers.actorId, actor.id)))
        ).map((a) => a.flagId),
      )
    : new Set<string>();
  const sentFor = new Set(mine.flatMap((s) => s.flagIds));
  const targets = reached.filter((f) => f.clearedBy === null && !answered.has(f.id) && !sentFor.has(f.id));
  const order = (f: FlagRow) => (f.severity === "person" ? 0 : 1);
  const rank = (f: FlagRow) => RULE_ORDER.indexOf(f.ruleId) >>> 0;
  targets.sort((a, b) => order(a) - order(b) || rank(a) - rank(b) || a.ruleId.localeCompare(b.ruleId) || a.file.localeCompare(b.file) || (a.lineStart ?? 0) - (b.lineStart ?? 0));
  const rounds = actor.kind === "reviewer" ? row.run.sendBacks : mine.filter((s) => s.state === "replayed").length;
  return { run: row.run, latestN, flags: targets, sent: mine.map((s) => s.note), rounds };
}

/** This person's send-backs on a run, oldest first (each is tied to their decision row). */
export async function mySendBacks(db: Db, workspace: Workspace, actor: Actor, runId: string) {
  return db
    .select({ id: sendBacks.id, round: sendBacks.round, note: sendBacks.note, flagIds: sendBacks.flagIds, state: sendBacks.state, refusalCode: sendBacks.refusalCode, netlifySessionId: sendBacks.netlifySessionId, checks: sendBacks.checks, createdAt: decisions.createdAt })
    .from(sendBacks)
    .innerJoin(decisions, eq(decisions.id, sendBacks.decisionId))
    .where(and(eq(sendBacks.runId, runId), eq(decisions.runId, runId), eq(decisions.workspaceId, workspace), eq(decisions.actorKind, actor.kind), eq(decisions.actorId, actor.id)))
    .orderBy(decisions.createdAt);
}

/** Flags grouped by rule, in the order given (needs a person first). */
export function classesOf(list: FlagRow[]): NoteClass[] {
  const byRule = new Map<string, NoteClass>();
  for (const f of list) {
    const c = byRule.get(f.ruleId) ?? { ruleId: f.ruleId, severity: f.severity, flags: [] };
    c.flags.push(f);
    byRule.set(f.ruleId, c);
  }
  return [...byRule.values()];
}

export const flagsKey = (ids: string[]) => createHash("sha256").update([...ids].sort().join(",")).digest("hex");

const refOf = (f: FlagRow): NoteRef => ({ file: f.file, start: f.lineStart, end: f.lineEnd, side: f.side });

/** One reference in the note's words: "src/a.js line 3", "tests/b.js lines 1-40 (removed)", or the file. */
export function refText(r: NoteRef): string {
  if (r.file === "*") return "the whole change";
  if (r.start === null || r.end === null) return r.file;
  const span = r.start === r.end ? `line ${r.start}` : `lines ${r.start}-${r.end}`;
  return `${r.file} ${span}${r.side === "old" ? " (removed)" : ""}`;
}

function refsText(c: NoteClass): string {
  const refs = c.flags.map((f) => refText(refOf(f)));
  const shown = [...new Set(refs)].slice(0, REFS_PER_CLASS_MAX);
  const more = new Set(refs).size - shown.length;
  return `${shown.join("; ")}${more > 0 ? `; and ${more} more` : ""}`;
}

/** The note as the agent reads it: the opening, then one numbered item per class with its references. */
export function composeNote(opening: string, classes: NoteClass[], items: string[]): string {
  const lines = classes.map((c, i) => `${i + 1}. ${items[i]} (${refsText(c)})`);
  const text = `${opening}\n\n${lines.join("\n")}`;
  return text.length <= NOTE_MAX_CHARS ? text : `${text.slice(0, NOTE_MAX_CHARS - 1)}…`;
}

export { NOTE_WHY_MESSAGES } from "./note-messages.mts";

/** Team notes appended to a drafted note, at most. */
const TEAM_NOTES_MAX = 10;
const TEAM_NOTES_HEADING = "Also, as the team asks:";

/** The drafted note with the team's notes after it, as data the reviewer sees and edits: one "- " line each, capped. */
export function withTeamNotes(text: string, teamNotes: string[]): string {
  if (teamNotes.length === 0) return text;
  const full = `${text}\n\n${TEAM_NOTES_HEADING}\n${teamNotes.map((n) => `- ${n}`).join("\n")}`;
  return full.length <= NOTE_MAX_CHARS ? full : `${full.slice(0, NOTE_MAX_CHARS - 1)}…`;
}

export const rulesNote = (classes: NoteClass[]) => composeNote(RULES_OPENING, classes, classes.map((c) => RULE_ASKS[c.ruleId] ?? ASK_FALLBACK));

const clean = (v: unknown) => (typeof v === "string" ? sanitize(v).replace(/\s+/g, " ").trim() : "");

/**
 * Checks the writer's answer: an opening, and exactly one item per class in order (numbered 1 to n),
 * each with text. Over-long text is cut. Null when it doesn't fit.
 */
export function parseNote(answer: string, classCount: number): { opening: string; items: string[] } | null {
  const o = jsonObject(answer);
  if (!o || !Array.isArray(o.items) || o.items.length !== classCount) return null;
  const opening = clean(o.opening);
  if (!opening) return null;
  const items: string[] = [];
  for (const [i, raw] of (o.items as unknown[]).entries()) {
    const item = raw as { class?: unknown; text?: unknown } | null;
    if (!item || item.class !== i + 1) return null;
    const text = clean(item.text);
    if (!text) return null;
    items.push(text.slice(0, ITEM_MAX_CHARS));
  }
  return { opening: opening.slice(0, OPENING_MAX_CHARS), items };
}

/** The <findings> block: each class with its rule, how many places and the rule's reason, never a hidden file. */
export function findingsBlock(classes: NoteClass[], hidden: (file: string) => boolean): string {
  return classes
    .map((c, i) => {
      const shown = c.flags.filter((f) => !hidden(f.file));
      const reason = shown[0]?.reason ?? "(about files the model is not shown)";
      const places = shown.map((f) => refText(refOf(f))).slice(0, REFS_PER_CLASS_MAX);
      const hiddenCount = c.flags.length - shown.length;
      return quoteData(
        [
          `class[${i + 1}] rule ${JSON.stringify(c.ruleId)}, ${c.severity === "person" ? "needs a person" : "worth a look"}, ${c.flags.length} ${c.flags.length === 1 ? "place" : "places"}`,
          `  reason: ${reason}`,
          ...places.map((p) => `  at: ${p}`),
          ...(hiddenCount ? [`  and ${hiddenCount} in files the model is not shown`] : []),
        ].join("\n"),
      );
    })
    .join("\n");
}

/** One more drafted note for this person today, or false at the cap: a conditional upsert, so two requests can't both pass. */
async function claimNote(db: Db, actor: Actor, cap: number, now: Date): Promise<boolean> {
  if (cap <= 0) return false;
  const rows = await db
    .insert(usageCounters)
    .values({ key: `note:${actor.kind}:${actor.id}`, day: now.toISOString().slice(0, 10), count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.key, usageCounters.day], set: { count: sql`${usageCounters.count} + 1` }, setWhere: sql`${usageCounters.count} < ${cap}` })
    .returning({ count: usageCounters.count });
  return rows.length > 0;
}

export type DraftResult = { ok: true; note: Note } | { ok: false; code: "not_found" | "not_reviewed" | "nothing_to_send" | "rounds_used" };

/**
 * Drafts the note for this person's next send-back on a run. `capPerDay` is CAP_NOTES_PER_VISITOR_PER_DAY:
 * a cache hit doesn't count against it, and past it the draft comes from the rules.
 */
export async function draftNote(
  db: Db,
  gateway: Gateway | null,
  workspace: Workspace,
  actor: Actor,
  runId: string,
  opts: { capPerDay: number; now?: Date },
): Promise<DraftResult> {
  const now = opts.now ?? new Date();
  const t = await noteTargets(db, workspace, actor, runId);
  if (!t) return { ok: false, code: "not_found" };
  if (!t.run.tier || !t.run.latestSessionId || t.run.state !== "done") return { ok: false, code: "not_reviewed" };
  if (t.rounds >= SENDBACKS_PER_RUN_MAX) return { ok: false, code: "rounds_used" };
  if (t.flags.length === 0) return { ok: false, code: "nothing_to_send" };
  const classes = classesOf(t.flags);
  const flagIds = t.flags.map((f) => f.id);
  // The site's rules (from its production rules file) and this person's saved notes ride along.
  const [site] = await db.select({ rules: sites.rules }).from(sites).where(and(eq(sites.id, t.run.siteId), eq(sites.workspaceId, workspace)));
  const teamNotes = [...new Set([...(site?.rules?.notes ?? []).map(clean).filter(Boolean), ...(await mySavedNotes(db, workspace, actor, t.run.siteId))])].slice(0, TEAM_NOTES_MAX);
  const base = { flagIds, classes: classes.map((c) => ({ ruleId: c.ruleId, refs: c.flags.map(refOf) })), round: t.rounds + 1, teamNotes };
  const rulesOnly = (why: Note["why"]): DraftResult => ({ ok: true, note: { text: withTeamNotes(rulesNote(classes), teamNotes), source: "rules", why, ...base } });

  const p = prompt("note");
  const key = flagsKey(flagIds);
  const [cached] = await db
    .select({ text: notes.text })
    .from(notes)
    .where(and(eq(notes.sessionId, t.run.latestSessionId), eq(notes.flagsKey, key), eq(notes.promptVersion, p.version)));
  if (cached) return { ok: true, note: { text: withTeamNotes(cached.text, teamNotes), source: "ai", why: null, ...base } };
  if (!gateway) return rulesOnly("off");
  if (!(await claimNote(db, actor, opts.capPerDay, now))) return rulesOnly("cap");

  const excluded = (site?.rules?.excludedPaths ?? []).map(globMatcher);
  const hidden = (file: string) => file !== "*" && (isLockFile(file) || excluded.some((m) => m(file)));
  const user = fill(p.user, {
    findings: findingsBlock(classes, hidden),
    claim: (await unsupportedClaim(db, t.run.reviewStamp as ReviewStamp | null)).map((s, i) => quoteData(`claim[${i + 1}] ${s}`)).join("\n") || "(none)",
    site_notes: (site?.rules?.notes ?? []).map((n) => quoteData(`- ${clean(n).slice(0, 300)}`)).join("\n") || "(none)",
    already_sent: (await hideFiles(db, t.run.id, hidden, t.sent.slice(-SENT_NOTES_MAX))).map((n, i) => quoteData(`note[${i + 1}] ${clean(n).slice(0, NOTE_MAX_CHARS)}`)).join("\n") || "(none)",
  });
  const result = await gateway.call({
    purpose: "note",
    role: "writer",
    workspaceId: workspace,
    runId: t.run.id,
    prompt: { version: p.version, system: p.system },
    user,
    maxOutputTokens: NOTE_MAX_OUTPUT_TOKENS,
    parse: (text) => parseNote(text, classes.length),
  });
  if (!result.ok) return rulesOnly(result.outcome === "refused_budget" ? "budget" : "unavailable");
  const text = composeNote(result.value.opening, classes, result.value.items);
  await db
    .insert(notes)
    .values({ sessionId: t.run.latestSessionId, flagsKey: key, promptVersion: p.version, text, callId: result.callId })
    .onConflictDoNothing({ target: [notes.sessionId, notes.flagsKey, notes.promptVersion] });
  return { ok: true, note: { text: withTeamNotes(text, teamNotes), source: "ai", why: null, ...base } };
}

/**
 * Earlier notes as the model may see them: a note to the agent cites every file, so each name of a file a
 * model may not see (a flag's, or any file of the run's diffs not sent to models) is replaced first.
 */
async function hideFiles(db: Db, runId: string, hidden: (file: string) => boolean, list: string[]): Promise<string[]> {
  if (list.length === 0) return list;
  const flagged = await db.select({ file: flags.file }).from(flags).where(eq(flags.runId, runId));
  const diffFiles = await db.select({ files: diffs.files }).from(sessions).innerJoin(diffs, eq(diffs.id, sessions.diffId)).where(eq(sessions.runId, runId));
  const names = new Set<string>();
  for (const f of flagged) if (hidden(f.file)) names.add(f.file);
  for (const d of diffFiles) for (const f of d.files) {
    if (!f.sentToModels || hidden(f.path)) names.add(f.path);
    if (f.oldPath && hidden(f.oldPath)) names.add(f.oldPath);
  }
  const ordered = [...names].filter(Boolean).sort((a, b) => b.length - a.length);
  return list.map((n) => ordered.reduce((text, name) => text.split(name).join("(a file not shown)"), n));
}

/** The claim's sentences the run's audit didn't find in the diff. */
async function unsupportedClaim(db: Db, stamp: ReviewStamp | null): Promise<string[]> {
  const callId = stamp?.audit?.callId;
  if (!callId) return [];
  const [a] = await db.select({ status: audits.status, marks: audits.marks }).from(audits).where(eq(audits.callId, callId));
  if (a?.status !== "ok") return [];
  return ((a.marks as { source: string; sentence: string; verdict: string }[] | null) ?? [])
    .filter((m) => m.source === "claim" && m.verdict === "unsupported")
    .map((m) => clean(m.sentence).slice(0, 500));
}
