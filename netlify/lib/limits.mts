// The limits of docs/data-dictionary.md, Limits. Raising or removing one is High tier and the PR says
// so (REVIEW.md rule 2); test/limits.test.mts holds them to the doc.
export const DIFF_MAX_BYTES = 100 * 1024;
/** The most of a diff the collector downloads; past it the rest is never read (the run is "not fully read"). */
export const DIFF_DOWNLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const PROMPT_MAX_CHARS = 4_000;
export const CLAIM_MAX_CHARS = 4_000;
export const TITLE_MAX_CHARS = 200;
export const NOTE_MAX_CHARS = 2_000;
export const ANSWER_WORD_MAX = 80;
export const RULES_FILE_MAX_BYTES = 16 * 1024;
export const SENDBACKS_PER_RUN_MAX = 3;
export const MODEL_TIMEOUT_MS = 50_000;
/** Agent Runners reads are retried at most this many times, after 1, 2 and 4 seconds. */
export const API_RETRY_DELAYS_MS = [1_000, 2_000, 4_000] as const;
/** Each Agent Runners call gives up after this long. */
export const API_TIMEOUT_MS = 20_000;
/** Pages of runs or sessions read per list call, at most (100 per page). */
export const API_PAGE_SIZE = 100;
export const API_MAX_PAGES = 10;
/** The large-change rule: more than this many changed lines, or more than this many files. */
export const LARGE_CHANGE = { lines: 400, files: 15 } as const;
/** Flags stored per diff, at most: those that need a person first. */
export const FLAGS_PER_DIFF_MAX = 200;
/** The most characters of data (the diff and the agent's text) in one model call: far below the gateway's 200k-token input. */
export const MODEL_INPUT_MAX_CHARS = 200_000;
/** The most tokens a summary may write (thinking included); the budget reserves this much before each call. */
export const SUMMARY_MAX_OUTPUT_TOKENS = 2_000;
/** One sentence of a summary, or its "what it didn't touch". */
export const SUMMARY_SENTENCE_MAX_CHARS = 500;
/** Runs reviewed (summary, audit, tier) per collection, at most: the newest open ones. */
export const REVIEW_RUNS_MAX = 100;
/** The most tokens an audit may write (thinking included); the budget reserves this much before each call. */
export const AUDIT_MAX_OUTPUT_TOKENS = 4_000;
/** Sentences of the claim, or of the summary, sent to the audit; the rest stay in the last one. */
export const AUDIT_SENTENCES_MAX = 30;
/** Line ranges kept per mark, mismatch or "needs a person". */
export const LINES_PER_MARK_MAX = 10;
/** Runs on one morning's page, at most: the newest open ones and those decided since the collection. */
export const MORNING_RUNS_MAX = 100;
/** "Try your own diff": the most of a pasted diff read, in bytes; a bigger one is refused, never cut. */
export const TRY_DIFF_MAX_BYTES = 16 * 1024;
/** "Try your own diff": the most files in a pasted diff. */
export const TRY_FILES_MAX = 20;
/** "Try your own diff": the claim and the task a visitor may add. */
export const TRY_CLAIM_MAX_CHARS = 1_000;
export const TRY_TASK_MAX_CHARS = 500;
/** "Try your own diff": each model call's timeout, so the summary and the audit, each retried once, fit a synchronous function's 60 seconds. */
export const TRY_MODEL_TIMEOUT_MS = 13_000;
/** The most tokens a drafted note may write (thinking included); the budget reserves this much before each call. */
export const NOTE_MAX_OUTPUT_TOKENS = 1_500;
