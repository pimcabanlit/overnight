// The Drizzle schema: docs/data-dictionary.md, Tables. A change here updates that page and adds a
// migration made by `npm run db:generate` (never `drizzle-kit push` or `migrate`). Every row that
// belongs to a morning carries workspace_id, and every query filters by it (REVIEW.md rule 5).
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });

export type SiteRules = { sensitivePaths: string[]; excludedPaths: string[]; notes: string[] };
export type DiffFile = {
  path: string;
  oldPath: string | null;
  status: "added" | "deleted" | "modified" | "renamed" | "binary";
  added: number;
  removed: number;
  sentToModels: boolean;
  read: boolean;
};
export type LineRef = { file: string; start: number; end: number; side: "new" | "old" };

export const workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  replaysSendBacks: boolean("replays_send_backs").notNull().default(false),
});

export const sites = pgTable(
  "sites",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    netlifySiteId: text("netlify_site_id").notNull(),
    netlifyAccountId: text("netlify_account_id").notNull(),
    name: text("name").notNull(),
    productionUrl: text("production_url").notNull(),
    rulesPath: text("rules_path").notNull().default("OVERNIGHT.md"),
    rules: jsonb("rules").$type<SiteRules>(),
    rulesHash: text("rules_hash"),
    rulesReadAt: at("rules_read_at"),
    /** What the last read of the rules file found (netlify/lib/team-rules.mts); null until read. */
    rulesStatus: text("rules_status"),
  },
  (t) => [
    unique("sites_workspace_site").on(t.workspaceId, t.netlifySiteId),
    check("sites_rules_status", sql`${t.rulesStatus} is null or ${t.rulesStatus} in ('ok', 'missing', 'too_large', 'no_sections', 'unreachable')`),
  ],
);

export const collections = pgTable(
  "collections",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    day: date("day", { mode: "string" }).notNull(),
    from: at("from").notNull(),
    to: at("to").notNull(),
    state: text("state").notNull().default("queued"),
    errorCode: text("error_code"),
    runsSeen: integer("runs_seen").notNull().default(0),
    runsNew: integer("runs_new").notNull().default(0),
    sessionsNew: integer("sessions_new").notNull().default(0),
    startedAt: at("started_at"),
    finishedAt: at("finished_at"),
    /** The morning briefing's "bigger picture", written once by the writer model after the review (Phase 6, task 5); null when no model was asked. */
    bigPicture: jsonb("big_picture").$type<{ text: string; callId: string; promptVersion: string }>(),
  },
  (t) => [
    unique("collections_workspace_day").on(t.workspaceId, t.day),
    check("collections_state", sql`${t.state} in ('queued', 'running', 'done', 'failed')`),
  ],
);

export const diffs = pgTable("diffs", {
  id: id(),
  hash: text("hash").notNull().unique(),
  text: text("text").notNull(),
  bytesReceived: integer("bytes_received").notNull(),
  files: jsonb("files").$type<DiffFile[]>().notNull(),
  fullyRead: boolean("fully_read").notNull(),
});

export const runs = pgTable(
  "runs",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    netlifyRunId: text("netlify_run_id").notNull(),
    title: text("title").notNull().default(""),
    state: text("state").notNull(),
    branch: text("branch"),
    previewUrl: text("preview_url"),
    createdAt: at("created_at"),
    doneAt: at("done_at"),
    latestSessionId: uuid("latest_session_id").references((): AnyPgColumn => sessions.id),
    tier: text("tier"),
    tierReasons: jsonb("tier_reasons"),
    /** What the last review read and sent (netlify/lib/stamp.mts); null until reviewed. */
    reviewStamp: jsonb("review_stamp"),
    status: text("status").notNull().default("open"),
    sendBacks: integer("send_backs").notNull().default(0),
  },
  (t) => [
    unique("runs_workspace_run").on(t.workspaceId, t.netlifyRunId),
    index("runs_workspace_state").on(t.workspaceId, t.state),
    check("runs_tier", sql`${t.tier} is null or ${t.tier} in ('look_closely', 'one_look', 'skim')`),
    check("runs_status", sql`${t.status} in ('open', 'approved', 'archived')`),
    check("runs_send_backs", sql`${t.sendBacks} between 0 and 3`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    runId: uuid("run_id").notNull().references(() => runs.id),
    netlifySessionId: text("netlify_session_id").notNull().unique(),
    n: integer("n").notNull(),
    prompt: text("prompt").notNull().default(""),
    claim: text("claim").notNull().default(""),
    agent: text("agent"),
    model: text("model"),
    state: text("state").notNull(),
    credits: numeric("credits", { precision: 10, scale: 4 }),
    deployUrl: text("deploy_url"),
    diffId: uuid("diff_id").references(() => diffs.id),
    /** The run's whole diff after this session (a send-back's convergence checks read it); null when not read. */
    runDiffId: uuid("run_diff_id").references(() => diffs.id),
    /** RULES_VERSION when the scanner read this session's diff; null for a session with no diff. */
    rulesVersion: text("rules_version"),
    isSendBack: boolean("is_send_back").notNull().default(false),
    recorded: boolean("recorded").notNull().default(false),
  },
  (t) => [index("sessions_run").on(t.runId)],
);

export const sendBacks = pgTable("send_backs", {
  id: id(),
  runId: uuid("run_id").notNull().references(() => runs.id),
  decisionId: uuid("decision_id").references((): AnyPgColumn => decisions.id),
  round: integer("round").notNull(),
  note: text("note").notNull(),
  flagIds: jsonb("flag_ids").$type<string[]>().notNull(),
  netlifySessionId: text("netlify_session_id"),
  state: text("state").notNull(),
  refusalCode: text("refusal_code"),
  checks: jsonb("checks"),
});

export const flags = pgTable(
  "flags",
  {
    id: id(),
    runId: uuid("run_id").notNull().references(() => runs.id),
    sessionId: uuid("session_id").notNull().references(() => sessions.id),
    ruleId: text("rule_id").notNull(),
    rulesVersion: text("rules_version").notNull(),
    severity: text("severity").notNull(),
    file: text("file").notNull(),
    lineStart: integer("line_start"),
    lineEnd: integer("line_end"),
    side: text("side").notNull().default("new"),
    reason: text("reason").notNull(),
    clearedBy: uuid("cleared_by").references(() => sendBacks.id),
  },
  (t) => [
    index("flags_run").on(t.runId),
    check("flags_severity", sql`${t.severity} in ('person', 'look')`),
    check("flags_side", sql`${t.side} in ('new', 'old')`),
  ],
);

export const answers = pgTable(
  "answers",
  {
    id: id(),
    flagId: uuid("flag_id").notNull().references(() => flags.id),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    actorKind: text("actor_kind").notNull(),
    actorId: text("actor_id").notNull(),
    answer: text("answer").notNull(),
    word: text("word"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("answers_flag_actor").on(t.flagId, t.actorKind, t.actorId),
    check("answers_answer", sql`${t.answer} in ('fixed', 'wrong', 'intentional', 'doesnt_matter')`),
    check("answers_actor_kind", sql`${t.actorKind} in ('visitor', 'reviewer')`),
  ],
);

export const gatewayCalls = pgTable("gateway_calls", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
  runId: uuid("run_id").references(() => runs.id),
  purpose: text("purpose").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  sent: jsonb("sent").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  credits: numeric("credits", { precision: 10, scale: 4 }),
  ms: integer("ms"),
  outcome: text("outcome").notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
});

export const summaries = pgTable(
  "summaries",
  {
    id: id(),
    diffHash: text("diff_hash").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    status: text("status").notNull(),
    sentences: jsonb("sentences").$type<{ text: string; files: string[] }[]>(),
    untouched: text("untouched"),
    callId: uuid("call_id").references(() => gatewayCalls.id),
  },
  (t) => [unique("summaries_cache").on(t.diffHash, t.model, t.promptVersion)],
);

export const audits = pgTable(
  "audits",
  {
    id: id(),
    diffHash: text("diff_hash").notNull(),
    claimHash: text("claim_hash").notNull(),
    summaryId: uuid("summary_id").references(() => summaries.id),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    status: text("status").notNull(),
    marks: jsonb("marks"),
    mismatch: jsonb("mismatch"),
    needsPerson: jsonb("needs_person"),
    callId: uuid("call_id").references(() => gatewayCalls.id),
  },
  (t) => [unique("audits_cache").on(t.diffHash, t.claimHash, t.summaryId, t.model, t.promptVersion)],
);

export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    runId: uuid("run_id").notNull().references(() => runs.id),
    sessionId: uuid("session_id").references(() => sessions.id),
    actorKind: text("actor_kind").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    detail: jsonb("detail"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("decisions_run").on(t.runId)],
);

export const notes = pgTable(
  "notes",
  {
    id: id(),
    sessionId: uuid("session_id").notNull().references(() => sessions.id),
    flagsKey: text("flags_key").notNull(),
    promptVersion: text("prompt_version").notNull(),
    text: text("text").notNull(),
    callId: uuid("call_id").references(() => gatewayCalls.id),
  },
  (t) => [unique("notes_cache").on(t.sessionId, t.flagsKey, t.promptVersion)],
);

export const usageCounters = pgTable(
  "usage_counters",
  {
    key: text("key").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.day] })],
);

export const budgetDays = pgTable("budget_days", {
  day: date("day", { mode: "string" }).primaryKey(),
  credits: numeric("credits", { precision: 10, scale: 4 }).notNull().default("0"),
});

export const reviewerSessions = pgTable("reviewer_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  createdAt: at("created_at").notNull().defaultNow(),
  expiresAt: at("expires_at").notNull(),
});

/** A send-back's reason a person saved: it rides along with their next drafted notes on that site (Phase 5, task 2). */
export const savedNotes = pgTable(
  "saved_notes",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    actorKind: text("actor_kind").notNull(),
    actorId: text("actor_id").notNull(),
    text: text("text").notNull(),
    sendBackId: uuid("send_back_id").references(() => sendBacks.id),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("saved_notes_actor_text").on(t.siteId, t.actorKind, t.actorId, t.text),
    check("saved_notes_actor_kind", sql`${t.actorKind} in ('visitor', 'reviewer')`),
  ],
);

/**
 * The self-check's scores (Phase 6, task 1; netlify/lib/selfcheck.mts): the current models and prompts over
 * the eval set (the ten seed runs), one row per scoring. A complete score is never made twice for the same
 * models, prompt versions, rules version and eval set.
 */
export const evalScores = pgTable(
  "eval_scores",
  {
    id: id(),
    createdAt: at("created_at").notNull().defaultNow(),
    evalVersion: text("eval_version").notNull(),
    /** `stand-in` (diffs made from sample-site/) until the real seed runs replace them, then `seed`. */
    evalSource: text("eval_source").notNull(),
    rulesVersion: text("rules_version").notNull(),
    writerProvider: text("writer_provider").notNull(),
    writerModel: text("writer_model").notNull(),
    auditorProvider: text("auditor_provider").notNull(),
    auditorModel: text("auditor_model").notNull(),
    summaryPrompt: text("summary_prompt").notNull(),
    auditPrompt: text("audit_prompt").notNull(),
    /** `complete`, or `incomplete` when a run wasn't summarized or audited (the budget, the cap, an error). */
    status: text("status").notNull(),
    planted: integer("planted").notNull(),
    caught: integer("caught").notNull(),
    clean: integer("clean").notNull(),
    falseAlarms: integer("false_alarms").notNull(),
    cases: integer("cases").notNull(),
    verdictsRight: integer("verdicts_right").notNull(),
    credits: numeric("credits", { precision: 10, scale: 4 }).notNull().default("0"),
    details: jsonb("details").notNull(),
  },
  (t) => [
    index("eval_scores_created").on(t.createdAt),
    check("eval_scores_status", sql`${t.status} in ('complete', 'incomplete')`),
  ],
);
