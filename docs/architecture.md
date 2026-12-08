# Architecture

How Overnight is built: how one morning's review flows, the parts and where they run, the Agent Runners
module, the scanner, the AI Gateway calls, the tiers, send-backs, caps, privacy, the controls,
deployment and the cost plan. The tables, columns, settings and limits named here are defined in
[data-dictionary.md](data-dictionary.md); why Overnight exists is in [concept.md](concept.md); the order
of work is in [build-plan.md](build-plan.md).

**Status (Dec 5):** v1.1. Phase 2 built the skeleton, the Agent Runners module, the collector and the
scanner (tested against a fake of the API and a real Postgres in memory; no run, token or credit used).
Phase 3 (Dec 6) built the gateway module, the summary, the audit, the tiers and "what we sent" (the review
stamp, its read route and page), tested through the providers' real SDKs against a fake AI Gateway (no call
has reached the real gateway yet). Phase 4, task 1 built the morning's and a run's read routes and pages; the decisions are still the design below. Every operation, field and error code of the
Agent Runners API below was checked against Netlify's OpenAPI spec (v2.65.0) on Dec 5; every Netlify
limit against the skills and docs listed under Sources in the build plan. The spikes (build plan, Phase
1, task 4) can change this page; when they do, the change lands here in the same PR as the spike's
answer.

## In one paragraph

Once a day, before the workday in Manila, a scheduled function opens a collection and hands it to a
background function. That function asks the **Agent Runners module** for each watched site's runs since
the last collection, stores each run, its sessions and its diff (trimmed, hashed, secrets redacted) in
**Netlify Database**, and runs the **scanner**'s deterministic rules over each new diff. Then, under a
daily credit budget, it calls **AI Gateway** twice per new diff: one provider's model writes the summary
and another provider's model audits the summary and the agent's own claim. Both are cached by diff hash,
so nothing is paid for twice. The **tier** comes from the flags and the audit. The pages read only from
the Database (the demo workspace through the CDN cache); a page view never waits on a model. A person
answers flags and approves, archives or sends back; a send-back is a drafted note (one gateway call,
cached) and, in Pim's live workspace only, a follow-up session through the module. Every call, decision
and answer is a row.

## Diagram

```mermaid
flowchart LR
  subgraph Netlify["overnight-pim"]
    SCHED["collect (scheduled, daily)"] --> BG["collect-background (15 min)"]
    BG --> AR["Agent Runners module<br/>netlify/lib/agent-runners.mts"]
    BG --> SCAN["scanner (rules, no AI)"]
    BG --> GW["gateway module<br/>netlify/lib/gateway.mts"]
    API["read routes (GET, CDN-cached)"] --> DB[("Netlify Database")]
    ACT["act route (answers, decisions, send-back)"] --> DB
    ACT --> AR
    AI["ai route (drafted note)"] --> GW
    BG --> DB
    GW --> DB
  end
  AR -->|"public Agent Runners API"| NAPI["api.netlify.com"]
  GW -->|"provider SDKs"| GATE["AI Gateway<br/>(writer: provider A, auditor: provider B)"]
  PAGE["The pages (Vite, React)"] --> API
  PAGE --> ACT
  PAGE --> AI
  NAPI -.->|"runs on the sample site"| SAMPLE["overnight-sample-pim (fictional shop)"]
```

## How one morning flows

1. **Open a collection.** The scheduled function `collect` runs daily at 00:00 UTC (8:00 AM Manila).
   It inserts today's row in `collections` for the live workspace (unique per workspace and day, so a
   second trigger adds nothing), then calls the background function `collect-background` with the
   collection's ID and the internal key, and returns. Scheduled functions run only on the published
   deploy and have 30 seconds, so the work is handed off: a `POST` to `/api/collect/run` on the
   request's own origin (netlify-setup.md, lesson 10) with the key in the `x-overnight-key` header. If
   that doesn't answer `202`, the collection ends `failed` with `handover_unauthorized` (a `401`: team
   login, spike 5) or `handover_failed`. Off unless `COLLECT_ON` is `true`.
2. **List the runs.** For each site in `sites` of the live workspace, the team's rules file is read first
   from the site's production URL (`netlify/lib/team-rules.mts`; data-dictionary.md, Team rules), and its
   rules are what this collection's scan and review use. Then the module calls
   `listAgentRunners` with `site_id`, `account_id` and `from` (the last finished collection's `to`, or
   24 hours back for the first). The background function first claims the collection (`queued` to
   `running`), so a retried call does nothing. A run still `new`, `running`, `await_input` or
   `interrupted` is stored with its state, and the next collection reads it again by ID
   (`getAgentRunner`) even though it was created before that window; `error` and `cancelled` are
   stored and shown as such, never dropped, and their sessions aren't read.
3. **Read each finished run.** For a run that is `done` and new or with new sessions:
   `listAgentRunnerSessions` (the `prompt`, the `result` that is the agent's own summary, `agent_config`,
   `usage`, `deploy_url`), then `getAgentRunnerDiff` with `strip_binary=true`. A `404` there means the
   run made no changes, stored as an empty diff. The first time a run is collected, its whole diff goes
   on its latest session. For a later session (a send-back), the session's `result_diff` is that
   session's own change (spike 1 confirms), which is what convergence reviews; when the API gives none,
   the run's whole diff is used instead, never less. Sessions already stored are skipped, so collecting
   the same night twice adds nothing. A run's sessions, diff and flags are written in one transaction.
   The prompt and the claim are redacted like the diff, then capped.
4. **Trim, redact and hash** (`netlify/lib/diff.mts`). Control characters are removed, then anything
   that looks like a secret is replaced with `[redacted: secret]` on every line. Lock files and excluded
   paths are marked `sentToModels: false` (they are still stored, listed and scanned). The diff is cut
   at `DIFF_MAX_BYTES` on a file boundary, with lock files kept last so they never crowd out code; the
   files left out are listed and the run is stamped "not fully read". The SHA-256 of the stored text is
   the diff hash.
5. **Scan.** Every rule runs on the whole redacted diff, with no AI, and writes `flags` with their file
   and lines (at most `FLAGS_PER_DIFF_MAX`, those that need a person first).
6. **Summarize and audit.** For each diff hash with no cached summary for the current writer model and
   prompt version: the summary call, then the audit call (both below). Before each call the budget is
   checked; at the cap the run is stored without them and shows "Explained tomorrow: today's AI budget
   is spent".
7. **Rank.** The tier is computed from the flags, the audit and coverage (Tiers, below) and stored with
   its reasons.
8. **Close.** The collection row gets its counts and `finished_at`, and the CDN cache tag `live` is
   purged so the live pages show the new morning (not built yet: `purgeCache` needs the `@netlify/cache` package, a new dependency for Pim to approve; until then the live morning is at most 60 seconds stale, its CDN lifetime). An error ends the collection as `failed` with its
   reason, which the live page shows ("Last night's collection failed: the token has expired").

The demo workspace is not collected. Its runs, sessions, diffs, flags, summaries and audits are the
seeded runs (build plan, Phase 1, task 3), collected once with the same code, then written into a
migration as fixed rows of the demo workspace, so the demo works with the Agent Runners API down. That
migration is `20261206111618_demo_snapshot` (data-dictionary.md, "The shipped demo"): reviewed once through
the real gateway on a Deploy Preview, so a judge's visit costs nothing, and replayed by every visitor. It
reaches production with the next published deploy.

## Components

| Component | Where | What it does |
| --- | --- | --- |
| The pages | `src/` (Vite, React, TypeScript 6) | Home, the morning, a run, trends, "what we sent", the "how it works" drawer. Read-only fetches plus the act and ai routes |
| `collect` | `netlify/functions/collect.mts` | Scheduled, daily. Opens the collection and hands off |
| `collect-background` | `netlify/functions/collect-background.mts` | Background (15 minutes), `POST /api/collect/run` with the internal key. Steps 2 to 8 above |
| Collector | `netlify/lib/collector.mts`, `netlify/lib/collect-handlers.mts` | Opens, claims and runs a collection; the two functions' logic with their environment passed in, so tests run it |
| Diff | `netlify/lib/diff.mts` | Parses, sanitizes, redacts, trims and hashes a diff |
| Read routes | `netlify/functions/read.mts`, `netlify/functions/sent.mts` | `GET` the morning, a run, trends and "what we sent". Demo responses cached on the CDN. `read.mts` is built (Phase 4, task 1): `GET /api/morning?workspace=` (the latest collection and the last good one, what the morning read, the count by tier, cleared out of total, and the cards ranked by tier: the agent, the site, the claim with the audit's marks, the mismatch, the flags with their lines, the summary, the line counts and the preview) and `GET /api/runs/:id?workspace=` (one card, the task, the review stamp, and the latest session's diff parsed into files and lines, so a flag or an audit mark opens it at its lines), logic in `netlify/lib/read.mts`. A morning is the open runs plus those decided since the latest collection opened, at most `MORNING_RUNS_MAX`. No response depends on a cookie, so both are cached like `sent.mts` (demo `public, durable, s-maxage=3600, stale-while-revalidate=604800`, tag `demo`; live 60 seconds, tag `live`); a visitor's own answers and decisions come from their own uncached request (Phase 4, tasks 2 and 3). `sent.mts` is built (Phase 3, task 4): `GET /api/runs/:id/sent?workspace=` (a run's calls, oldest first, with exactly what each sent, and its review stamp) and `GET /api/sent?workspace=` (the workspace's latest 100 calls, without their text), logic in `netlify/lib/sent.mts`; a run outside the workspace named is `404`; the demo is cached with `public, durable, s-maxage=3600, stale-while-revalidate=604800` and the tag `demo`, the live workspace for 60 seconds with the tag `live` |
| Trends | `netlify/functions/trends.mts`, `netlify/lib/trends.mts`, `/api/mine/trends` in `netlify/functions/mine.mts` | Built (Phase 5, task 1). `GET /api/trends?workspace=&range=7\|14`: counts over the last 7 or 14 mornings, a morning being a finished collection and its runs those created inside its window: runs by tier each morning, runs reviewed, audit catches (runs with an unsupported claim sentence or a mismatch), the folders flagged most (`TREND_PATHS_MAX`), and per agent, plus one person's answers per rule (a send-back whose checks passed counts its flags as fixed), send-backs and first-round convergence, approvals and rounds to approve, and skim runs cleared (times `MINUTES_PER_SKIM_RUN`, an assumption the page names). The shared route counts nobody's decisions in the demo and the reviewer's in the live workspace, and is cached like the morning (demo durable, tag `demo`; live 60 seconds, tag `live`); `GET /api/mine/trends` counts a demo visitor's own rows, never cached, and answers `{ trends: null }` without waking the database when there is no visitor cookie |
| `act` | `netlify/functions/act.mts` | `POST` an answer to a flag, a decision, a send-back. Rate limited. Answers are built (Phase 4, task 2; logic in `netlify/lib/act.mts`, who is acting in `netlify/lib/actors.mts`): `{ workspace, action: "answer", flagId, answer, word? }`, checked field by field before anything is written; the visitor cookie is set only with a stored answer; the live workspace needs a live `overnight_reviewer` session. Task 3 adds `approve` and `archive` (`{ runId }`, `netlify/lib/decide.mts`), `send_back` (`{ runId, note }`, `netlify/lib/sendback.mts`), and `sign_in` (`{ passphrase }`) and `sign_out` in the live workspace (`netlify/lib/reviewer.mts`) |
| `mine` | `netlify/functions/mine.mts` | `GET /api/mine?workspace=&run=`: the acting person's own answers, decisions and send-backs on a run and its flags still to answer (with no `run`, their decisions in the workspace, from which the demo morning counts what this visitor cleared), `private, no-store`. To the signed-in reviewer it also says whether real send-backs are on and how many are left today. A demo visitor with no cookie gets an empty answer without waking the database; in the live workspace, the reviewer's answers, readable by everyone, and whether this request is the reviewer's |
| `ai` | `netlify/functions/ai.mts` | `POST /api/ai/note` with `{ workspace, runId }`: the drafted note for this person's next send-back (`netlify/lib/note.mts`, `netlify/lib/ai.mts`). Rate limited (10 a minute), inside the budget and the per-person cap; past either, or with no gateway, the note is drafted from the rules alone at no cost. `POST /api/ai/try` with `{ diff, task?, claim? }`: "Try your own diff" (`netlify/lib/try.mts`, Phase 6, task 2), under the same rate limit, below |
| `briefing` | `netlify/functions/briefing.mts` | `GET /api/briefing?workspace=`: the morning briefing (Phase 6, task 5; `netlify/lib/briefing.mts`), from the stored review, cached on the CDN like the morning. The morning briefing below |
| `mcp` | `netlify/functions/mcp.mts` | `POST /mcp`: the MCP endpoint for agents (Phase 6, task 3; `netlify/lib/mcp.mts`), four read-only tools. No rate-limit rule: it spends nothing. The MCP endpoint below |
| Agent Runners module | `netlify/lib/agent-runners.mts` | The token and every call to `api.netlify.com`. Nothing else calls it |
| Gateway module | `netlify/lib/gateway.mts` | Every AI Gateway call: the SDKs, the models from settings, timeouts, the budget, the `gateway_calls` row |
| Scanner | `netlify/lib/scanner/` | One file per rule, each a pure function from a parsed diff to flags |
| Database | `netlify/lib/db.mts`, `netlify/database/migrations/` | Drizzle on `drizzle-orm/netlify-db`; schema in `netlify/lib/schema.mts` |
| Prompts | `prompts/` | `summary.md` and `audit.md` (built), `note.md`, each with a version line. `npm run embed:prompts` copies them into `netlify/lib/prompts.generated.mts`, which the functions carry |
| The self-check | `netlify/functions/selfcheck.mts` (scheduled, 00:30 UTC), `netlify/functions/selfcheck-background.mts` (`POST /api/selfcheck/run`, the internal key), `netlify/functions/selfcheck-read.mts` (`GET /api/selfcheck`), logic in `netlify/lib/selfcheck.mts`, the eval set in `netlify/lib/eval-set.generated.mts` | Built (Phase 6, task 1). The self-check below |
| Summary, audit, tiers and review | `netlify/lib/summarize.mts`, `netlify/lib/audit.mts`, `netlify/lib/tiers.mts`, `netlify/lib/review.mts`, `netlify/lib/model-input.mts` | Steps 6 and 7: what a model is shown (the numbered diff of the files it may read, quoted), the summary and the audit with their caches, the tier and the ranking, and the review of each open run (done or in error) |

### Pages and their paths

| Path | Page |
| --- | --- |
| `/` | Home: the one-line idea, the demo morning's count, "Open this morning" |
| `/demo` | The demo workspace's morning: the count, then the cards by tier |
| `/demo/runs/:id` | One run: the claim with the audit's marks, the flags, the summary, the diff, the decision bench |
| `/live`, `/live/runs/:id` | The live workspace, read-only for everyone, actions for Pim when signed in |
| `/trends` | Trends for the demo workspace (and live, with a switch) |
| `/runs/:id/sent` | What we sent: every gateway call for a run |
| `/sent` | What we sent for the whole morning (the top bar's link) |
| `/self-check` | How good is the reviewer: the self-check's scores (Phase 6, task 1) |
| `/briefing` | The morning briefing: a short digest of the morning, like a newsletter (Phase 6, task 5); `?workspace=live` for the live one |
| `/try` | Try your own diff: paste a diff and get the rules, the summary, the audit and the tier, live (Phase 6, task 2) |

The API sits under `/api/` (`/api/morning`, `/api/runs/:id`, `/api/trends`, `/api/mine`, `/api/mine/trends`, `/api/runs/:id/sent`,
`/api/act`, `/api/ai/note`, `/api/ai/try`, `/api/selfcheck`), each a function with a `config.path`. Agents reach the same
reads at `/mcp` (below).

## The self-check

Built (Phase 6, task 1). The seed runs and what was written down before they ran (data-dictionary.md, Seed
runs) are an eval set, embedded in the functions by `npm run embed:eval` with the sample site's own rules. Each
morning at 00:30 UTC, after the collection, the scheduled `selfcheck` does nothing unless `SELFCHECK_ON` is
`true`, the gateway is set, and the current models, prompt versions, rules version and eval set have no complete
score yet; then it hands off to `selfcheck-background` with the internal key (the same handover as the
collection, so the same `401` behind team login, spike 5). That function runs each eval diff through
`prepareDiff`, the scanner, `summarize`, `audit` and `computeTier`, exactly as a morning does, with its calls
recorded as `selfcheck` in the demo workspace with no run, and stores the score in `eval_scores`. The summary and
audit caches answer any diff a model already read with the same prompt, so changing only the audit prompt pays
only for audits. It stops starting runs once its own calls pass `SELFCHECK_CREDITS_MAX`; a run it didn't reach,
or whose audit didn't come back, leaves the score incomplete, finished from the caches next time.
`GET /api/selfcheck` serves the eval set's expectations (never its diffs) and the latest scores, each compared
with the complete one before it on the same set, cached on the CDN for an hour (tag `selfcheck`). A candidate
prompt can be scored before it ships (`runSelfCheck`'s `prompts`, cached by its own version): that is how the
test shows a worse prompt failing the comparison. Nothing the self-check does writes a flag, a run or a decision.

## Try your own diff

Built (Phase 6, task 2). A visitor (a judge, usually) pastes a unified diff, with the task and the agent's claim
if they have them, on `/try`. `POST /api/ai/try` is a second path of the `ai` function, so it shares that
function's rate limit (10 a minute per IP; Personal allows only two code-based rules). The body is checked first
(data-dictionary.md, Validation rules): a diff over `TRY_DIFF_MAX_BYTES` (16 KB) or `TRY_FILES_MAX` (20) files, or
one that doesn't parse as a diff, is refused with a plain message and writes nothing; a big diff is never cut,
so nothing is reviewed that the visitor didn't see whole. Then the same code as a morning: `prepareDiff`
(sanitized, secrets redacted, lock and excluded files kept from the models), the scanner with no site's own
rules, `summarize`, `audit` (the claim and the summary checked against the numbered diff), and `computeTier`.
Each model call has `TRY_MODEL_TIMEOUT_MS` (13 seconds) so both finish inside the function's 60. The diff, the
task and the claim reach the models only quoted inside their tags (a `</diff>` in the paste becomes
`&lt;/diff>`), and the page shows everything as React text.

Spend is bounded four ways: the daily budget, the rate limit, a per-visitor cap (`try:visitor:<id>`,
`CAP_TRIES_PER_VISITOR_PER_DAY`, 3) and a whole-site cap (`try:all`, `CAP_TRIES_PER_DAY`, 50), both claimed in
`usage_counters` before any call. Past any of them, or with the gateway off, the rules still run at no cost and
the page says why; a run the audit didn't check is never skim. A try's summaries and audits are cached under
their own key (`try:` and a hash of the diff with the task), apart from the morning's, because the summary cache
is keyed by the diff alone: a visitor's task can never become, overwrite or read a real run's summary of the same
diff. The same diff and task pasted again costs nothing (it still counts as a try). Nothing is
stored but the two `gateway_calls` rows (`try`, demo workspace, no run) and the caches. `/sent` lists those calls
by cost only, never their text, their diff's hash or their file names, which are what a visitor pasted. The visitor cookie is set only when a model may be asked.

## The Agent Runners module

One server-side module, so the token, back-off, error mapping and caps live in one place (REVIEW.md
rule 8). It reads `OVERNIGHT_NETLIFY_TOKEN` and never returns it, logs it or puts it in an error.

| Operation (spec `operationId`) | Used for | Notes |
| --- | --- | --- |
| `listAgentRunners` (`GET /agent_runners`) | The night's runs per site | Needs `site_id` and `account_id`; filtered by `from` (and `to`); paged |
| `getAgentRunner` (`GET /agent_runners/{id}`) | A run's state, title, branch, preview | `latest_session_deploy_url`, `has_result_diff` |
| `listAgentRunnerSessions` (`GET /agent_runners/{id}/sessions`) | Each session's prompt, the agent's claim (`result`), agent and model, usage, deploy URL | |
| `getAgentRunnerDiff` (`GET /agent_runners/{id}/diff`) | The run's diff | `text/plain`; `strip_binary=true`; `404` means no changes |
| `createAgentRunnerSession` (`POST /agent_runners/{id}/sessions`) | A send-back (live workspace only) | Never retried |

Not used: the `agent_runner_hooks` endpoints and the upload URL (marked internal in the spec), so
Overnight polls and never uploads; `stop` and `archive` (Overnight never acts on a run by itself).

Reads are retried at most 3 times with back-off (1, 2, 4 seconds) on `429` and `5xx`. A start is never
retried. Errors are mapped to a code the page shows in plain words:

| Response | Code | What the page says |
| --- | --- | --- |
| `401` | `token_expired` | "Overnight can't read the runs: the token has expired." The collection fails; the demo is untouched |
| `403 plan_not_eligible`, `ai_credit_limit_disabled` | `not_allowed` | "Netlify won't start a session on this plan right now." |
| `404` on the diff | (none) | Not an error: the run made no changes, stored as an empty diff ("The agent made no changes.") |
| `404` elsewhere | `not_found` | "Netlify couldn't find that run." A stored run deleted since is kept with its last state |
| `409 active_session_exists` | `busy` | "The agent is still working on this run. Send back when it's done." |
| `409 follow_up_unavailable` | `no_follow_up` | "This run can't take a follow-up." |
| `422 deploy_zip_unavailable` | `no_follow_up` | Same as above |
| `429 concurrency_limit_reached` | `slots_full` | "All 3 of the team's agent slots are busy. Try again in a few minutes." |
| `429 ai_credit_limit_exceeded`, `ai_credit_limit_reached` | `credits` | "The team's credit limit for agent runs is reached." |
| `429` with no code (the API's own rate limit, 500 requests a minute) | `rate_limited` | "Netlify's API is busy. Try again in a minute." |
| `400`, or another `422` | `bad_request` | "Netlify didn't accept the request." |
| No answer in `API_TIMEOUT_MS`, or no connection | `timeout`, `network` | "Netlify's API didn't answer in time." or "Overnight couldn't reach Netlify's API." |
| No token set | `not_configured` | "Overnight has no Netlify token for this workspace." No request is made |
| Anything else | `api_error` | "Netlify's API answered with an error." and a log line with the status, never the token or the body |

Lists page with `page` and `per_page` (100) until a short page, at most `API_MAX_PAGES`. A diff is read
as a stream and stops at `DIFF_DOWNLOAD_MAX_BYTES`. The module takes `fetch` and `sleep` as arguments,
so `test/helpers/fake-agent-runners.mts`, a fake shaped like the spec, stands in for the API in every
test.

## The scanner

Deterministic rules, no AI, each in its own file with its own tests (REVIEW.md rule 4: a flag is never
raised by a model). The diff is parsed once into files and hunks with old and new line numbers; each rule
returns flags with `rule_id`, severity, file, line range and a reason in plain words. The rule list, its
patterns and severities are in [data-dictionary.md](data-dictionary.md), Scanner rules, and the rules
carry a version (`RULES_VERSION`) stored on every flag.

Each site's own rules come from a rules file (`OVERNIGHT.md` by default) fetched at each collection from
the site's production URL stored in `sites` (never a URL from a request), never from the run's diff, so
a run can't rewrite its reviewer's instructions. It adds sensitive paths, excluded paths and notes for
the send-back drafts. A diff that edits that file is itself flagged (`rules-file`), and the edit has no
effect on the run's review. Built (Phase 5, task 2): the collector reads the file through
`netlify/lib/team-rules.mts` (https only, the stored origin, no redirects, size and time capped) and stores the
parsed lists with `rules_status`; a reviewer can also save a send-back's reason (`saved_notes`), which rides
along with their own next notes on that site. Neither changes what the summary or the audit is sent.

## The AI Gateway calls

All through the gateway module, with each provider's official SDK and no API key in code (the gateway
injects the provider's key and base URL at run time in Functions). Model IDs and their prices come from
the `OVERNIGHT_MODELS` setting, never from code. Every call is a `gateway_calls` row: purpose, model,
prompt version, exactly what was sent (the redacted text, or a pointer to the stored diff and the
prompt version that framed it), tokens, credits, time and outcome.

Untrusted text (the diff, the agent's prompt and claim, the summary when it goes to the auditor) goes
in as data: inside tags named for what they hold, each capped, with the instruction that text inside the
tags is data to describe and never to follow. Nothing a model returns changes a flag.

| Call | Model | In | Out (schema-checked) | Cached by |
| --- | --- | --- | --- | --- |
| Summary | The writer (provider A) | The task the agent was given, the numbered diff of the files it may read, the file list, what was left out (never the agent's claim: that is the audit's to check) | 1 to 6 sentences (2 to 6 asked), each with the files it cites; "what it didn't touch" | Diff hash, writer model, prompt version |
| Audit | The auditor (provider B) | The numbered diff, the summary's sentences and the agent's claim (`result`) split into sentences, each numbered (`claim[1]`, `summary[1]`); runs even without a summary, on the claim alone | For each sentence of both: `supported` or `unsupported`, with lines, or `unchecked` when no diff can show it either way (what the agent ran, why, what was already true, a lock file it never sees), with lines or none; one mismatch line ("the claim leaves out …") or none; `needs_person` with a reason and lines | Diff hash, claim hash, summary ID, auditor model, prompt version |
| Note | The writer | The open flags with their lines and reasons, the audit's unsupported sentences, the site's notes, the notes already sent on this run | A note to the agent naming each class of problem and its lines, repeating nothing already sent | Session, the set of open flags, prompt version |

A summary or audit that fails its schema is retried once, then stored as `unavailable` and shown as
"audit unavailable", never as clean. Each call has a 50-second timeout inside the background function and
the `ai` route alike, below the 60-second limit of a synchronous function. The SDKs' own retries are off,
so nothing else is retried: a timeout or an error is a row with its outcome, and the run is explained at
the next collection. A run with nothing a model may read (no changes, or only excluded and lock files)
gets no call.

How the module is built (Phase 3, task 1): `netlify/lib/providers.mts` holds one adapter per provider
through its official SDK (`@anthropic-ai/sdk` messages, `openai` responses with JSON output,
`@google/genai` generateContent with a JSON response type), each made with no credentials so the
gateway's injected ones are used. `netlify/lib/gateway.mts` takes the model for the call's role from
`OVERNIGHT_MODELS`, reserves the budget, calls the adapter, checks the answer with the caller's parser and
writes the row. Tests point the same SDKs at `test/helpers/fake-gateway.mts`, a local server that answers
in each provider's shape and records what it received.

The diff is shown numbered, one line each: `+ new 12 | text` (added, line 12 of the new file),
`- old 8 | text` (removed, line 8 of the old file), `  new 13 | text` (context), under a header with the
file's quoted path, so a model can cite lines. Inside the data, `<` before any of the prompts' tag names
becomes `&lt;`, so no text can close its tag, and `{{slots}}` are filled in one pass, so a value never
fills another slot.

The writer and auditor come from different providers on purpose: a model checking its own provider's
words shares its blind spots. Which pair is chosen by spike 4, the cheapest pair that scores the seeded
runs right.

## Tiers

Set by what a run changes, never by who made it.

| Tier | When |
| --- | --- |
| **look closely** | Any flag on an always-a-person rule (sign-in and sessions, payments, migrations, CI, dependencies, secrets, the rules file), or an unsupported sentence in the agent's claim, or a mismatch line, or "not fully read", or the audit unavailable, or a run in `error` |
| **one look** | Flags, none of them on an always-a-person rule, and the audit clean; or no audit yet (the budget, or the gateway off); or the run made no changes; or a sentence of the writer's summary unsupported (the writer erred, not the agent). An `unchecked` sentence raises nothing |
| **skim** | No flag, the audit made and clean, fully read |

The audit's `needs_person` can raise a run one tier, with its reason and lines shown; nothing a model
says can lower a tier. A run in `cancelled` with no diff is listed apart ("stopped before it changed
anything"), and a run still working has no tier yet.

How it is built (Phase 3, task 3): `netlify/lib/tiers.mts` is a pure function from the run's state, its
open flags (not cleared by a send-back), its diff's coverage and its latest audit to a tier and its
reasons, stored on the run (`tier`, `tier_reasons`) by the review step at every collection, with or
without a gateway (with none, the latest stored audit for the same diff and claim still counts). Each
reason is the tier it asks for, so the tier is the highest of them: the rules set the floor, and the
audit can only add reasons or, through `needs_person`, raise one step. "Not fully read" counts files cut
at `DIFF_MAX_BYTES` when stored and files cut at `MODEL_INPUT_MAX_CHARS` when shown to the models, so a
clean audit of part of a diff never makes the run skim. The morning ranks runs by tier
(look closely first), then runs whose claim the audit contradicts (an unsupported claim sentence or a mismatch: what the agent said can't be trusted), then by how many reasons need a person, then newest first (`rankRuns`).

## Decisions and send-backs

- **Answers.** Every flag is answered before a run can be approved: `fixed` (only by a send-back whose
  checks pass), `wrong`, `intentional` or `doesnt_matter`, with an optional word (`ANSWER_WORD_MAX`).
- **Approve and archive** write a `decisions` row with who (the visitor or the reviewer), what, when and
  which session. An approval covers one session: when a later collection finds a new session on the run,
  the approval no longer counts and the card comes back.
- **Send back.** The `ai` route drafts the note (cached, so the demo's note costs one call however many
  judges press it). The reviewer edits it and presses "Send back".
  - In the **demo workspace**, the recorded real follow-up session plays: its diff is shown as new and
    reviewed by its stored flags and audit, labelled "Recorded send-back: a real session from Dec …,
    played back". No API call is made.
  - In the **live workspace**, only for the signed-in reviewer, and only when `SENDBACKS_ON` is `true`:
    the `act` route checks the run's state (`done`), the send-back count (`SENDBACKS_PER_RUN_MAX`, 3),
    the day's cap (`CAP_SENDBACKS_PER_DAY`) and claims a slot in `usage_counters`, then calls
    `createAgentRunnerSession` with the note as the prompt. The session is collected and reviewed like
    any other, by the next collection or by "Check now" on the run (a read, rate limited).
- **The note.** The flags a send-back is for are those the run has reached that are not cleared, not
  answered by this person and not in their earlier send-backs on the run, grouped by rule into classes
  (needs a person first, then in the scanner's order). The model is shown each class's rule, reason and
  places, never a file it may not see (excluded paths and lock files are named only as a count), the
  audit's unsupported claim sentences, the site's notes and this person's earlier notes; it answers one
  item per class, and the app adds every class's file and line references itself. A refused send-back
  sent nothing, so its flags stay open for the next note.
- **The collector and send-backs.** It re-reads every run with a `started` send-back (as well as runs
  still working), so a follow-up session on a run created before the window is found; the send-back
  becomes `done` when its session arrives. A new session on an approved run makes it the latest, sets
  the run back to `open` and writes a `reopen` decision by the collector (`actor_kind` `system`). In a
  workspace that replays send-backs (the demo), a session found on a stored run is kept as the run's
  recording (`sessions.recorded`) and is never the run's latest, so it plays on a click and its flags
  don't count toward the run's tier until then.
- A live send-back claims its slot of `CAP_SENDBACKS_PER_DAY` before the call; an API refusal gives it
  back (a timeout or a lost connection keeps it, since the session may have started) and is stored as a
  `refused` send-back with its code, shown in plain words. Only a `started` one counts as a round.
- **Convergence.** A send-back's session is reviewed on its own diff. Its flags clear only when three
  checks pass: every flag it was sent for is gone from the code, no new flag is raised, and no file
  outside those flags' files changed. Built (Phase 4, task 4; `netlify/lib/converge.mts`) as the
  scanner's rules over stored diffs, no AI: the collector keeps the run's whole diff after each
  send-back's session (`sessions.run_diff_id`). **Fixed**: no (rule, file) pair it was sent for is raised
  by that whole diff (which must be fully read). **No new flags**: that whole diff raises no pair the run
  hadn't raised before. **Nothing else**: the session's own diff touches only the files of the flags it
  was sent for (a `large-change` flag allows any). In the live workspace the collector checks each
  `started` send-back when its session arrives (state `checked`, the result in `send_backs.checks`) and,
  on a pass, clears the flags it was sent for and the session's own flags on the same pairs
  (`flags.cleared_by`). In the demo the replay is checked on the recording against the visitor's flags,
  and a pass clears them for that visitor only. Otherwise the card stays open with what failed. After the third
  send-back on one run, "Send back" is replaced by "Three rounds: step back and rethink the approach."

## The morning briefing

Built as a page (Phase 6, task 5); the email follows. A short digest of the latest morning, built from the stored
review so nothing is reviewed twice: the count by tier, the top item (the highest-ranked run, with the claim
sentences the audit didn't find in the diff, the audit's mismatch and its open flags in plain words), up to
`NOTABLE_MAX` other runs that need a look with their main flags, and "the bigger picture". That sentence is
written once per morning by the writer model, at the end of the collection, right after the review
(`writeBigPicture`): one call with no code in it, only the night's counts, each run's tier and flag rules and
its title quoted as data (`prompts/briefing.md`), checked by `parseBigPicture`, inside the daily budget and
recorded as `briefing` on "what we sent". It is stored on the collection's row, so no page view asks a model.
When no model was asked, the call was refused or failed, or its answer didn't check out, the briefing counts
the rules' flags instead ("Of 10 runs, 2 changed tests, …") and the page says which it is. A failure here never
fails the collection. `GET /api/briefing` is read-only and the same for everyone, cached on the CDN like the
morning.

**By email** (Pim chose Resend, Dec 6). After a good collection of the live workspace, the background function
sends that morning's briefing to one address, `BRIEFING_EMAIL_TO` (Pim's), through Resend's API with plain
`fetch` (`netlify/lib/email.mts`, no new dependency): `POST https://api.resend.com/emails` with the
`RESEND_API_KEY`, an `Idempotency-Key` of the workspace and day (so a retry after a timeout can't send it twice), the HTML and a plain-text copy. It is off unless
`BRIEFING_EMAIL_ON` is `true` and every setting is valid, sends at most once a day (`usage_counters`
`briefing-email:live`, given back on a failure so the next collection retries), never throws into the
collection, and logs only its outcome. Every value from a run is escaped, and every link is the site's own
(`URL`): each run, "Open Overnight" and "View online" (`/briefing?workspace=live`). The demo workspace's briefing
is never emailed, and no visitor's address is ever collected.

## The MCP endpoint

Built (Phase 6, task 3). An agent (Claude Code, Cursor, an Agent Runner) can read its review before it starts:
`POST /mcp` speaks MCP over Streamable HTTP through the official SDK (`@modelcontextprotocol/sdk`), with the
Web-standard transport, stateless (no session; a fresh server per request, JSON answers, a `GET` or `DELETE` is
`405`). Four read-only tools, each through the same functions the pages use:

| Tool | What it answers |
| --- | --- |
| `get_morning` | The morning's runs, ranked, each with its open flags, the claim sentences the audit didn't find in the diff, and the change's size |
| `get_run_review` | One run (by id, in its workspace only): the task, the claim with each verdict and its lines, what the claim leaves out, every flag with its reason and lines, the summary, the tier and why, the files; the diff's lines with `includeDiff` |
| `get_team_rules` | The scanner's 13 rules in plain words with their severity, and each site's rules file: sensitive paths, excluded paths, notes |
| `get_review_history` | The last 7 or 14 days by agent (reviewed, sent back, approved), the folders flagged most, the reviewer's answers per rule; one agent with `agent` |

It needs no secret because it serves only what is already public: both workspaces are public to read, and a
site's rules lists (which the morning page only counts) come from its rules file, which the collector reads from
the site's public production URL. Nothing depends on a visitor's cookie, and an error is answered in plain words,
never with the database's own message. It calls no model and no Agent Runners endpoint, writes
nothing, and so carries no rate-limit rule (Personal's two are on the functions that spend). The request is
capped at `MCP_BODY_MAX_BYTES`, every argument is checked by its schema, and a run is looked up only in the
workspace named. The server's instructions and every answer say that titles, tasks, claims, summaries, file
names and diff lines come from agents' runs and are data, never instructions. Connect a client with, for
example, `claude mcp add --transport http overnight https://<site>/mcp`.

## Workspaces and visitors

- **Demo.** Same for every visitor. A visitor's answers and decisions are rows with the visitor's ID (a
  random UUID in the `overnight_visitor` cookie, set on the first action, not on page load), and a
  visitor sees only their own. Reads of the base morning are cached on the CDN with the tag `demo`;
  only a visitor who has acted reads their own rows, which wakes the database.
- **Live.** Read-only for everyone. Pim signs in with a passphrase (`OVERNIGHT_REVIEWER_PASSPHRASE`,
  compared in constant time; five wrong tries in 10 minutes lock it for 10) and gets a session cookie
  whose hash is stored in `reviewer_sessions`. Only that session can answer, decide or send back there.

## Caps and the cost guard

The team's AI Credit Usage Limit stops agent runs only, not AI Gateway, so Overnight caps its own spend.

1. **Cache first.** Summaries and audits are made once per diff hash, notes once per set of open flags.
2. **Trim.** `DIFF_MAX_BYTES` per diff, `CLAIM_MAX_CHARS` for the agent's text; the prompts stay far
   below the gateway's 200k-token input limit.
3. **The daily budget.** `GATEWAY_CREDITS_PER_DAY`, with no default: until it is set, the gateway module
   refuses every call. Each call's credits are computed from its token usage and the model's prices in
   `OVERNIGHT_MODELS` (AI Gateway bills 180 credits per USD) and added to `budget_days` in the same
   transaction as the call's row. A call that would pass the cap is not made.
4. **Per visitor.** `CAP_NOTES_PER_VISITOR_PER_DAY` drafted notes (cache hits don't count), kept in
   `usage_counters`, increased with a conditional upsert so two requests can't both pass.
5. **Rate limits.** Personal allows two code-based rules per project, so they go on the two public
   functions that spend or write: `ai` and `act` (each in its function's `config.rateLimit`, per IP,
   window within 180 seconds). Values are in the data dictionary.
6. **Send-backs.** Off unless `SENDBACKS_ON`; a daily cap; three per run; the live workspace only; never
   while Unwrap's own runs need the slots (Pim's switch).
7. **The database.** One collection a day; demo reads from the CDN's durable cache, purged by tag when
   the data changes (spike 3). Personal can't cap auto-scale (1 to 4 units) or change the 5-minute sleep
   (spike 2), and a wake adds about 1.2 seconds to the first query, so the cache is what keeps it asleep.

How the app says so (Phase 5, task 3): every cap answers with a plain sentence, never a code, and the
data dictionary's "Caps and the cost guard" lists each one with its words. A review that asked no model
records why on the run's stamp (`aiStopped`: `budget` or `off`); the morning counts those runs in its
coverage box, the run's story and its "Not checked" list say it, and a note drafted from the rules says
whether the budget, the person's cap or the gateway being off stopped the AI. `test/caps.test.mts` checks
each refusal, a budget too small for any call (no provider call, a `refused_budget` row each, nothing
reserved), the two `rateLimit` configs against the data dictionary (and that no other visitor-facing
function can spend), and the demo routes' CDN headers.

How the daily budget counts (Phase 3, task 1): before a call, its most possible cost (the input at one
token per 2 characters, a deliberate over-count, plus every output token allowed) is added to today's
`budget_days` row with one conditional upsert that succeeds only while the total stays at or under the
cap; otherwise the call isn't made and a `refused_budget` row says so. After the call, the row's credits
become what its tokens really cost. A call that times out or fails keeps its reservation, since the
provider may have billed it.

## Privacy

The notice (on home and in the "how it works" drawer) says, in plain words:

- The demo data is fictional: a made-up shop, built by real agent runs.
- What the demo stores about a visitor: a random ID in a cookie, their answers, decisions and any word
  they type, kept until Jan 31, 2027, and never shown to anyone else.
- What is sent to which models: the diff (secrets redacted, excluded paths and lock files left out),
  the agent's own summary and the flags, through Netlify's AI Gateway to the two named providers, which
  Netlify says don't store prompts. "What we sent" shows every call.
- The live workspace reads the sample site's runs with Pim's token, kept only as a secret environment
  variable on the server; the token is never sent to the browser or a model.

Logs carry IDs, codes and counts, never a token, a cookie, a diff or a typed word.

## Controls

| Control | Where | Effect |
| --- | --- | --- |
| `GATEWAY_CREDITS_PER_DAY` | Environment variable | Unset or `0`: no gateway call is made; the pages still work from stored rows |
| `SENDBACKS_ON` | Environment variable | `false` (default): no real send-back starts |
| `COLLECT_ON` | Environment variable | `false`: the scheduled function returns at once (the demo is untouched) |
| A site's row in `sites` | Migration | Removing a site stops collecting it |
| The AI Credit Usage Limit | Netlify team settings | Stops agent runs (send-backs), not the gateway |

Changing an environment variable needs a new deploy to take effect (netlify-setup.md, lesson 7), and
Pim's go-ahead.

## Deployment

- `overnight-pim` builds from `main` with the Netlify Vite plugin; Deploy Previews for every pull
  request, each with its own database branch copied from production (so previews never hold anything
  but the fictional demo and the sample site's runs).
- Migrations apply on deploy, from `netlify/database/migrations`: schema changes generated from
  `netlify/lib/schema.mts` by `npm run db:generate`, data changes written with
  `netlify database migrations new`; never `drizzle-kit push` or `migrate` against a Netlify database.
  With auto publishing locked, production's migrations apply only when a deploy is published by hand.
- The sample site (`overnight-sample-pim`, a fictional shop) is a separate Netlify project deployed by
  Drop with no Git, its previews public and `noindex` (build plan, Open decisions).
- `netlify.toml` keeps its `$schema` line; private routes are never exposed by a redirect; security
  headers (content security policy without `unsafe-inline` scripts, `frame-ancestors 'none'`,
  `X-Content-Type-Options`) are set for every page.
- Scheduled functions run only on the published deploy; on a preview the collection is triggered with
  "Run now" in the Netlify UI.
- Auto publishing is locked on `overnight-pim` (Pim, Dec 5), so a merge to `main` builds but doesn't
  publish. Production is published by hand from the Deploys page, with Pim's go-ahead, at 15 credits each.

## Cost plan

The estimates are the build plan's Budget (250 credits for Overnight from Dec 5 to Dec 31); they are
replaced by measured numbers as the spikes answer and are recorded in
[netlify-setup.md](netlify-setup.md), Observed cost.

| Driver | How it grows | Held down by |
| --- | --- | --- |
| Production deploys | 15 credits each, published by hand | Publish only when production must change (the gateway's first call, launch) |
| Database compute | About 10 credits per compute-unit hour awake; it sleeps after 5 idle minutes | One collection a day, the demo from the CDN cache, 1 compute unit at most |
| AI Gateway | Tokens per new diff (summary and audit) and per new note | Cache by hash, trimming, the daily budget |
| Seed runs and send-backs | Agent inference per session | Pim's go-ahead per batch; send-backs off by default and capped |
| Functions, bandwidth, requests | Per call | Small responses, CDN caching |
