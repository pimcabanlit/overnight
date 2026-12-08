# Build plan

How Overnight gets from an empty Netlify project to a Netlify Unwrapped Week 2 submission. It lists what
is already decided, what is still Pim's to decide, the order of work with a test for when each task is
done, the budget, the risks and their fallbacks, the judge's walkthrough and the submission checklist.

- **Submission deadline:** Mon **Dec 14, 2026, 11:59 PM Pacific** (Tue Dec 15, 3:59 PM Manila).
  **Target: submit on Mon Dec 14 by 10:00 PM Manila.** Tue Dec 15 until 3:59 PM is the buffer, not the
  plan.
- **Judging:** a pass/fail screen (fits the theme, meaningfully uses a featured primitive, follows the
  rules), then scoring from Dec 15 to 17 on creativity, use of the primitive and polish, equally weighted,
  winners on Dec 18. What is judged is the last production deploy before the deadline. After it, **no
  production deploys** of `overnight-pim` until Dec 18, and the app stays **public, working and free
  through Dec 31**.
- **Where it stands (Dec 5, 7 PM Manila):** the repo has the Claude Code and Netlify setup, `CLAUDE.md`,
  `REVIEW.md`, the PR template and [netlify-setup.md](netlify-setup.md) (PR #1, merged), this plan (PR
  #2), and the concept, architecture, data dictionary and requirements map (Dec 5). The look is in
  [look-and-feel.md](look-and-feel.md) with a clickable mockup (Dec 5). `overnight-pim` exists, is
  linked to the repo, builds Deploy Previews (PR #1's built in 10 seconds) and has one production deploy (a static page from Dec 3; auto publishing
  locked since Dec 5), so AI Gateway should already be on. No app code, no database, no environment
  variables, no sample site and no agent run yet. Team login protects every project on the team.
  **Unwrap (Week 1) has priority until it is submitted on Mon Dec 7**, so until then Overnight work is
  docs and spikes that spend nothing. **Dec 5, evening:** Pim asked to go ahead with Phase 2, which
  spends nothing (fakes and free Deploy Previews): the skeleton, the Agent Runners module, the collector
  and the scanner are in one PR (Phase 2, below).

What Overnight is and why goes in `concept.md`; how it fits together, the modules, caps and the cost
plan in `architecture.md`; the tables, settings, scanner rules and limits in `data-dictionary.md`; how
it looks in `look-and-feel.md`; every hackathon rule against its status in `requirements-map.md`
(Phase 1, task 1 writes them). The Netlify setup is in [netlify-setup.md](netlify-setup.md); the
guardrails and the Agent Runner, AI Gateway and Database rules are in [CLAUDE.md](../CLAUDE.md). This
plan is the order of work. Update a task's status in the same PR that finishes it.

## The idea in one paragraph

Overnight is the page a tech lead opens at 9 AM to see what their AI coding agents did overnight on
their Netlify sites: "something your team will open every morning". A scheduled function collects every
Agent Runner run since the last morning, with its diff and the agent's own summary of what it did, into
**Netlify Database**. Deterministic rules flag the risky lines first. Through **AI Gateway**, one model
explains each run in plain words and a second model from another provider audits that explanation and
the agent's own claim against the diff, sentence by sentence. Each run lands in a risk tier, and the
reviewer approves it, archives it or sends a drafted note back to the agent. Every decision, and every
answer to every flag, is stored, so Overnight learns which rules are noise, which agents need the most
send-backs and how many rounds a fix takes. The goal, borrowed from how the Claude Code team reviews its
own code: **the least human attention per run, with no more mistakes getting through.**

There are two workspaces. The **demo workspace** is a fixed morning of real runs on a fictional sample
site, with planted risks, that every visitor sees with no sign-in; a visitor's decisions there are kept
for that visitor only, so every judge starts from the same morning, and a send-back plays a recorded real
session. The **live workspace** is the same sample site collected by the real scheduled function every
morning, where only Pim can act.

## Decisions already made

| Topic | Decision |
| --- | --- |
| Name | **Overnight** |
| Track and theme | Track 2, **Work tools**: "something your team will open every morning" |
| Featured primitives | **AI Gateway** and **Netlify Database** both power core features: the gateway writes every summary, audit and send-back note across two providers; the Database holds every run, flag, summary (cached by diff hash), decision, answer and trend. Agent Runners is the data source only, a Week 1 primitive, and the submission says so |
| Concept (Dec 3) | Pim's use-case recommendation of Dec 3, the top pick of three: collect, scan, explain, audit, review, learn |
| Separate from Unwrap (Dec 3) | Its own repo and Netlify project; no shared code, environment variables or project. Reading Unwrap's docs for Netlify lessons is fine; copying its code is not (REVIEW.md rule 14) |
| Commits (Dec 3) | Authored as Pim with the Claude co-author trailer. `pimcabanlit` is a linked Git contributor, so they build (confirmed by PR #1, Dec 5) |
| Spending needs a yes (Dec 3) | Every agent run Claude starts, every production deploy, every environment variable and every database reset or migration outside a Deploy Preview needs Pim's go-ahead, with the agent and model named for a run |
| Plan and credits (Dec 5) | The team is on **Personal** (1,000 credits from Dec 5 to Jan 4, 3 active agent runs) and shares one balance with Unwrap. **777 credits were left on Dec 5, 7 PM Manila.** The AI Credit Usage Limit (500) stops agent runs only, never AI Gateway, so Overnight caps its own spend (Budget, below). Auto publishing on `overnight-pim` is locked (Pim, Dec 5), so merges to `main` build but don't publish; each production publish, done by hand, costs 15 credits |
| Repo setup (Dec 5, PR #1) | `CLAUDE.md`, `REVIEW.md`, the PR template, `.nvmrc` (Node 24), `.gitattributes` (LF), Database permissions in `.claude/settings.json`, and [netlify-setup.md](netlify-setup.md) |

## Open decisions (Pim)

Each one blocks the task named in "Needed by". The recommendation is what this plan assumes until Pim
decides.

| Decision | Options | Recommendation | Needed by |
| --- | --- | --- | --- |
| Where the runs come from | Netlify Agent Runner runs only, or GitHub pull requests too | **Agent Runner runs only.** That is the gap no tool fills (no cross-site view, no risk ranking, no check of the agent's claims), the API gives the agent's own summary per session (`result`), which the audit needs, and GitHub review is already served by Code Review and others | Phase 1, task 1 |
| The sample site | A new Netlify project without Git, deployed by Netlify Drop (runs start from that deploy), or one linked to a new GitHub repo (runs make branches) | **Without Git, by Drop**, as Unwrap's template proved works (its lessons 12 and 14): no branches, no contributor check, no second repo to keep. A fictional holiday shop with a login form, a session timeout, tests, a payments module, a migration, `package.json` and a CI file, so planted risks have somewhere to live. Previews public, `noindex`. In practice (Dec 6) the project shows as Netlify-managed Git with branch `main`, so each run was started with `--branch main`; each run's work still gets its own branch and preview | Phase 1, task 3 |
| Who can act | (a) No sign-in: everyone sees the demo workspace and actions there replay recorded results; (b) plus one reviewer account for Pim, whose passphrase is a secret environment variable, for the live workspace's real actions; (c) "Sign in with Netlify" (OAuth) for any team | **(a) and (b).** Netlify OAuth has no scopes, so a token grants a user's whole account: too much trust to ask of a judge for a hackathon. (c) stays a stretch goal (Phase 6) | Phase 4, task 3 |
| Send-back in the demo | Real follow-up sessions (credits and one of the team's 3 run slots, shared with Unwrap) or replays of recorded ones | **Replay in the demo workspace, real only in Pim's live workspace**, capped per day. The recorded send-back is a real session from the seeding (Phase 1, task 3), so nothing shown is staged | Phase 4, task 3 |
| Models | Which model writes and which audits, from two providers | **Measured (spike 4, Dec 6): `gpt-6-luna` writes, `claude-haiku-5-5` audits**, on the ten real seed runs: every planted risk caught, no false alarm, 9 of 10 claim verdicts right with prompt `audit-3`, about 0.33 credits a run. Haiku as the writer broke the summary's shape on 5 of 13 calls; Sonnet wasn't needed. Set in `OVERNIGHT_MODELS` (Pim's go-ahead, an environment variable) | Phase 3, task 1 |
| App stack | Any framework the Netlify Vite plugin supports | **Decided (built Dec 5, Phase 2):** **Vite 8 and React 19** with **Material UI 9** and React Router for the pages, **Netlify Functions** (scheduled and background ones too) for the API, **Netlify Database with Drizzle** (`drizzle-orm@beta`, 1.0.0-beta.22) for the data, TypeScript 6 (Unwrap's lesson: 7 breaks the Vite plugin), Node's own test runner with PGlite (a real Postgres in memory) for the database tests | Phase 2, task 1 |
| Ideas from Code Review (Pim's Dec 5 ask) | Adopt them or not: risk tiers set by the change, every flag answered, review that converges, an approval per session, the self-check, honest coverage | **Adopt all six**, built into Phases 3 to 5 below, with the self-check as the first stretch goal. They turn the dashboard into a review system, and each one stores its evidence in the Database | Phase 1, task 1 |
| Look and feel | The world the app lives in | **Decided (Pim, Dec 5): A, First light, in the Indigo palette**, chosen from a design exploration with the UI UX Pro Max skill: the night shift hands over to the morning, and the page brightens from graphite to indigo as runs are cleared. React with Material UI, themed from the tokens in [look-and-feel.md](look-and-feel.md). **Restyled (Pim, Dec 7): Night Chart**, from an infographic reference set: the same screens and words in a night-sky palette (coral, amber and mint tiers, periwinkle for actions), Outfit with large thin numbers, and JetBrains Mono | Phase 2, task 1; restyle Dec 7 |

## Phases

Each task has a **Done when** line: the check that proves it, not a description of the work. A phase is
done when every task in it is. Days are Manila time. Anything that starts an agent run, sets an
environment variable or deploys to production waits for Pim's go-ahead (see `CLAUDE.md`). **Plan very
carefully, understand deeply, absorb thoroughly and review/test accordingly.**

The rules for every phase:

- **Fakes first.** Every module that calls the Agent Runners API or AI Gateway is built and tested
  against a fake of it, so no test needs a token, a run or a credit.
- **Production is published by hand.** Auto publishing is locked, so merges cost nothing; each
  production publish costs 15 credits and needs Pim's go-ahead. Work is checked on free Deploy Previews.
- **The page never waits on a model.** Summaries and audits are made when runs are collected, in a
  background function, and read from the Database. A page view calls the gateway only for an action a
  person clicks (a drafted note), under the caps.

### Phase 1: Foundations and spikes (Sat Dec 5 to Tue Dec 8)

Unwrap ships first: until Mon Dec 7 this phase is docs and spikes that cost nothing, and the seed runs
wait for a free run slot and Pim's go-ahead.

1. **Docs and decisions.** This plan, then `concept.md`, `architecture.md`, `data-dictionary.md` and
   `requirements-map.md` (Dec 5), and `look-and-feel.md` with a clickable mockup in `docs/mockup/`
   (Dec 5, from Pim's design exploration), reviewed and merged, with `CLAUDE.md` and the README
   pointing to them. The open decisions above are answered.
   Done when: the PRs are merged, every open decision has Pim's answer or a dated "assumed", and
   `CLAUDE.md` lists the docs as the source of truth.
2. **The planted risks.** A written list, in `data-dictionary.md`, of the 8 to 10 seed runs: for each,
   the prompt the agent gets, what the agent will be told to claim (or will naturally claim), the risk
   planted in the diff (a deleted test, a skipped test, a changed session timeout, a new dependency, a
   migration, a CI file edit, a string that looks like a secret, a payments path), and the tier and flags
   Overnight must produce. Two runs are clean on purpose, so the self-check can count false alarms. The
   demo moment is one of the risky ones: "restyle the login form", whose diff also deletes a test and
   changes the session timeout.
   Done when: each seed run has its expected flags, tier and audit verdict written down before it runs,
   so the result can be scored rather than admired.
3. **The sample site and the seed runs.** The fictional shop (Open decisions, The sample site) as a new
   Netlify project, deployed by Drop with Pim's go-ahead, previews public. Then the seed runs, each with
   Pim's go-ahead naming the agent and model, spread across at least two agents (Claude and Codex) so the
   per-agent trends have something to show, plus one real send-back on the demo-moment run so the replay
   is a recording of a real session.
   Done when: every seed run is `done` with a diff and a public preview, the recorded send-back's
   session is `done`, and the credits each used are in [netlify-setup.md](netlify-setup.md), Observed
   cost.
   Status (Dec 5): the shop's files are in `sample-site/` (10 tests pass) and the exact prompts are in
   [seed-runs.md](seed-runs.md). Nothing is created on Netlify and no run has started; both wait for Pim's
   go-ahead after Unwrap ships on Dec 7.
   Status (Dec 6): **done**, with Pim's go-ahead per batch once Unwrap was submitted. `overnight-sample-pim`
   holds the shop; the ten seed runs are `done` with a diff and a preview each, six on Claude
   (`claude-haiku-5-5`: runs 4, 5, 6, 7, 8, 10) and four on Codex (`gpt-5.6-luna`: 1, 9; `gpt-6.1-terra`: 2, 3), and seed run 1's
   send-back is `done` with all three checks passing. Their sessions and diffs are in
   `test/fixtures/seed-real/` (`runs.json`, `diffs/`), and their credits in
   [netlify-setup.md](netlify-setup.md), Observed cost. What changed from the plan: Haiku refused to make
   run 1's false claim, so the demo moment runs on Codex (`gpt-5.6-luna`), which made it; run 4's first try on
   Codex stopped to ask for an environment variable and was re-run on Claude, whose claim is honest (the
   secret flag still catches the key); run 7 ran on Claude rather than Codex. Both agents still carry clean
   and risky runs.
   Netlify lowercased the shop's file names in its deploy, so the shop's home-page script and login test fail
   on the previews (the agents said so in their claims); left as is, since the diffs are what Overnight reads.
   The stand-in diffs are still what the tests use; replacing them is the next PR.
4. **Spikes.** Answer each question in the Spike log at the end of this file, with what was run and a
   date. They decide the architecture before code depends on it.
   1. **Agent Runners from a function.** With a token Pim sets as a secret on a Deploy Preview, can a
      function list a site's runs (`GET /agent_runners?site_id&account_id&from`, which needs both IDs),
      read each run's sessions with their `prompt`, `result` (the agent's own summary), `agent_config`
      and `usage`, and read the diff (`GET /agent_runners/{id}/diff`, `strip_binary=true`)? Does a
      session's `result_diff` hold that session's own changes, so a send-back can be reviewed as the new
      diff only? How big are the seeded diffs?
   2. **Database cost per wake.** Provision the database from a Deploy Preview, then measure on the
      usage page how much compute one cold query costs (the database sleeps after 5 minutes idle on
      Personal and bills about 10 credits per compute-unit hour). Can the auto-scale maximum be set to 1
      unit?
   3. **Keeping the database asleep.** Do `GET` responses from a function with
      `Netlify-CDN-Cache-Control: public, durable, s-maxage=…` and a `Netlify-Cache-Tag` serve the demo
      workspace from the CDN without waking the database, and does `purgeCache` by tag refresh them? The
      caching skill warns that password protection on any page turns caching off for the whole site, so
      check whether team login does too, and finish this spike once the site is public if it does.
   4. **Models.** The summary and the audit prompts, over the seeded diffs, on two or three model pairs
      from two providers through AI Gateway. Record tokens, credits (from the usage page), seconds, and
      the score against task 2's expected flags and verdicts.
   5. **Scheduled and background.** A scheduled function (30-second limit, runs only on the published
      deploy, "Run now" on a preview) hands the work to a background function (15 minutes, retried after
      1 and 2 minutes on an error). Does the handover work, and how long does collecting and reviewing
      the seed runs take?
   Done when: every spike has an answer and a date in the Spike log, the models are chosen, and the
   Budget's estimates are replaced by measured numbers.
   Status (Dec 5): spikes 2, 3 and 5 answered on PR 9's Deploy Preview (closed, never merged); spike 2's
   credits wait for the usage page. Spikes 1 and 4 wait for the seed runs.
   Status (Dec 6): spike 4 answered on the real seed runs (Spike log): `gpt-6-luna` writes, `claude-haiku-5-5`
   audits, with the audit's third verdict (`unchecked`, PR 39). Spike 1 still waits for a token on a preview.

### Phase 2: Collect and scan (Wed Dec 9)

1. **App skeleton.** The stack on `overnight-pim`: the morning page, a run's page, the trends page and
   the "how it works" drawer as placeholders; `@netlify/database` with the first migration; Deploy
   Previews on every PR. The look's base first: colour tokens, fonts, the top bar and the dawn frame
   (`look-and-feel.md`, once written).
   Done when: a PR's Deploy Preview shows each page with placeholder content at 375px and 1280px, its
   migration applies on the preview's database branch, and `npm run check` passes.
   Status (Dec 5): built. The pages (home, the morning, a run, trends, what we sent, not found) and the
   "how it works" drawer are placeholders that show no numbers, each saying which phase fills it; the
   tokens, self-hosted fonts, top bar and dawn frame follow `look-and-feel.md`, and
   `scripts/check-pages.mjs` opens every page at 375px and 1280px with reduced motion off and on (no
   console error, one `h1`, no sideways scroll). The first migration makes every table of the data
   dictionary and seeds the two workspaces; it applies on PGlite in `npm test`. The Deploy Preview's
   build and migration are checked on the PR.
2. **The Agent Runners module.** One server-side module (`netlify/lib/agent-runners.mts`) holds the
   token and every call: list runs per site, list sessions, read a run, read the diff, and later start a
   follow-up session. Reads retried with back-off, a start never retried, every error code mapped
   (`401` an expired token, `404` a run with no changes, `409`, `429`). Tested against a fake of the API.
   Done when: tests against the fake cover each call and each error, and nothing else in the repo calls
   `api.netlify.com`.
   Status (Dec 5): done. `netlify/lib/agent-runners.mts`, against `test/helpers/fake-agent-runners.mts`
   (shaped like the spec v2.65.0): paging, the download cap, back-off on `429`, `5xx`, timeouts and
   network errors, a start never retried, every error code, the token only in the header, and a test
   that walks the repo for any other caller of `api.netlify.com`.
3. **The collector.** A scheduled function every morning before the workday (one run a day, so the
   database wakes once, not every hour) hands off to a background function that lists each watched
   site's runs since the last collection and stores runs, sessions and diffs. Diffs are hashed and
   trimmed to the size cap; a diff over the cap is stored as "not fully read" with the files it covered.
   Done when: against the fake, a night with new runs, a quiet night, a failed run, a run still going, a
   huge diff and an expired token each end in the right rows, and a second collection of the same night
   adds nothing.
   Status (Dec 5): done against the fake and PGlite (`test/collector.test.mts`), plus a run with no
   changes, a send-back's own diff, and both functions' checks (off by default, the internal key, one
   collection a day, a retried call that does nothing, the `401` handover behind team login). It runs
   for real only once Pim sets `OVERNIGHT_NETLIFY_TOKEN`, `OVERNIGHT_INTERNAL_KEY` and `COLLECT_ON`, a
   migration adds the sample site's row, and `overnight-pim` is public (spike 5); the purge of the
   `live` cache tag is still to build: the read routes (Phase 4, task 1) cache the live morning for 60
   seconds, and `purgeCache` needs the `@netlify/cache` package, a new dependency waiting on Pim.
4. **The scanner.** Deterministic rules, no AI, each a small tested function that returns flags with
   their file and lines: deleted or skipped tests, sensitive paths (set per site), new or changed
   dependencies, migrations, CI and workflow files, strings that look like secrets (redacted before
   anything is stored or sent), and lock files. Each flag has a rule ID, a severity and a reason in
   plain words. Paths that always need a person (auth, payments, migrations, CI, dependencies) come from
   these rules, never from a model.
   Done when: each rule has tests on hand-written diffs, and the seeded diffs produce exactly the flags
   task 2 of Phase 1 wrote down.
   Status (Dec 5): the 13 rules are in `netlify/lib/scanner/`, each tested on hand-written diffs. Until
   the seed runs exist, stand-in diffs made from `sample-site/` (`test/fixtures/seed-diffs/`) raise
   exactly the expected flags of all ten rows, read from the data dictionary's table. The check on the
   real seeded diffs, and the measured run REVIEW.md asks for on a scanner change, wait for the seed
   runs (after Dec 7, Pim's go-ahead).

### Phase 3: Explain, audit and rank (Thu Dec 10)

1. **The summary.** Through AI Gateway with the chosen writer model and the provider's own SDK: what
   changed, why, and what it did not touch, in plain words, citing files. The diff and the agent's text
   go in as quoted, delimited, length-capped data, never as instructions. Stored keyed by diff hash and
   prompt version, so nothing is summarized twice. The prompt lives in `prompts/`.
   Done when: tests against a fake gateway show the prompt's shape, the cache hit on a second run, and
   the cap on input; and on the seeded runs (with Pim's go-ahead, credits recorded) every summary names
   the files it covers.
   Status (Dec 6): built and tested against the fake gateway (`test/summary.test.mts`,
   `test/gateway.test.mts`): the prompt's shape, the cache hit, the input cap, the budget, and every
   stand-in seed diff getting a summary whose sentences name their files. Waits on the real seed runs
   (after Dec 7) and Pim's go-ahead for spike 4's measured calls on them.
2. **The audit.** The second model, from another provider, gets the diff, the summary and the agent's
   own `result`, and marks each sentence `supported` or `unsupported` with the lines that show it, plus a
   mismatch line when the agent's claim leaves something out ("the agent says it only restyled the login
   form; the diff also changes the session timeout"). Structured output, checked against a schema; a
   malformed answer is retried once, then shown as "audit unavailable", never as clean.
   Done when: on the seeded runs, the audit marks the demo moment's claim unsupported with its lines, and
   finds no mismatch on the two clean runs.
   Status (Dec 6): built and tested against the fake gateway with scripted verdicts
   (`test/audit.test.mts`): the auditor's provider, numbered sentences, every mark with lines that exist,
   the demo moment's stored marks and mismatch, no mismatch on the clean stand-ins, "audit unavailable"
   after two malformed answers, and the cache. Whether a real model judges the demo moment right waits on
   the real seed runs (after Dec 7) and Pim's go-ahead for spike 4's measured calls.
3. **Risk tiers and the ranking.** Each run lands in one tier, set by what it changes, not by who or
   which agent made it: **skim** (no flag, audit clean), **one look** (flags, none on an always-a-person
   path) or **look closely** (an always-a-person path, an unsupported claim, or "not fully read"). One
   extra model question can raise a tier ("does this need a person even though its tier says no?"),
   never lower it.
   Done when: the seeded runs land in the tiers Phase 1, task 2 wrote down, and a test shows the model
   can raise a tier but not lower one.
   Status (Dec 6): built (`netlify/lib/tiers.mts`, stored by the review step) and tested
   (`test/tiers.test.mts`): the ten stand-in seed runs, collected end to end with scripted audits, land
   in the data dictionary's tiers (4 look closely, 4 one look, 2 skim), and a test over every combination
   of flags, coverage and audit shows the audit raises by one at most and never lowers. Waits on the real
   seed runs (after Dec 7) and the real audits (spike 4) to be scored the same way.
4. **Honest coverage.** Every run keeps a stamp of what was reviewed: the session, the diff hash, the
   rules version, the models, what was sent to each (with secrets redacted and excluded paths left out)
   and what it cost. A "what we sent" panel shows it, and each run says what these checks can't see
   (behaviour at run time, the preview's look, anything over the size cap).
   Done when: for each seeded run the panel shows exactly what the fake gateway received, and nothing
   from an excluded path or a redacted secret appears in it.
   Status (Dec 6): done against the stand-in seed diffs (`test/sent.test.mts`): each run's panel shows,
   byte for byte, every request the fake gateway received, and no excluded file, lock file or planted
   key appears in a request, a panel or a stored row. Every run keeps its stamp (`runs.review_stamp`),
   shown on `/runs/:id/sent` with what the checks can't see. The read route and page are built and
   checked at 375px and 1280px. To repeat on the real seed runs after Dec 7, with the real models.

### Phase 4: The morning page and decisions (Fri Dec 11 to Sat Dec 12)

1. **The morning page.** The headline count first ("4 look closely, 4 one look, 2 skim", or "Quiet
   night, nothing to review" when that is true), then the cards by tier: the agent, the site, the
   agent's claim with the audit's marks (unsupported sentences struck through), the flags, the summary
   and the preview link. A flag opens the diff at its lines.
   Done when: on the demo workspace, clicking the demo moment's flag lands on the deleted test's lines,
   and the page is checked at 375px and 1280px with reduced motion off and on.
   Status (Dec 6): built (`netlify/lib/read.mts`, `netlify/functions/read.mts`, the morning and run
   pages) and checked on the ten stand-in seed runs, collected and reviewed end to end into the demo
   workspace (`test/read.test.mts`): 4 look closely, 4 one look, 2 skim, ranked; the demo moment's claim
   struck with its lines; its `test-deleted` flag's lines are the deleted test's removed lines in the
   run's diff; the states (still working, stopped, a run in error, a failed collection over the last
   good morning, a quiet night). `scripts/check-pages.mjs` clicks the demo moment's flag on `/demo` and
   checks the deleted test's lines are in view at 375px and 1280px, reduced motion off and on, from
   fixtures written by that test. On the real demo workspace this waits for the seed runs (after Dec 7)
   and the migration that stores them.
   Status (Dec 6): the real demo workspace is migration `20261206111618_demo_snapshot`: the ten real seed
   runs collected and reviewed by the app's own code through the real gateway on spike PR 42's Deploy
   Preview (22 calls, 3.03 credits), 6 look closely, 2 one look, 2 skim (data-dictionary.md, "The shipped
   demo"). `test/demo-snapshot.test.mts` applies it and checks the demo moment first and struck, and every
   flag and mark landing on lines its run's diff holds. It shows on production after the next publish.
2. **Every flag answered.** Each flag must be answered before a run can be approved: fixed by a
   send-back, or closed as "wrong", "intentional" or "doesn't matter", with an optional word. Each answer
   is a row, which is how Overnight measures noise.
   Done when: a run with an open flag can't be approved, and each answer is stored with who, when and the
   flag's rule.
   Status (Dec 6): built (`netlify/lib/act.mts`, `POST /api/act` and `GET /api/mine`, the answer
   toggles on a run) and tested on the stand-in seed runs (`test/act.test.mts`): the approval gate
   (`openFlags`) stays shut until every flag the run has reached is answered or cleared; each answer is
   a row with the actor, the time and the flag (and so its rule); a changed answer is an
   `answer_changed` decision with the old and new; "fixed" is refused from a person; two visitors are
   kept apart; every refusal writes nothing and sets no cookie; the live workspace takes only a live
   reviewer session. The page check presses the answers and sees Approve's reason change. The Approve
   action itself is task 3, which reuses this gate.
3. **Approve, archive, send back.** Approve and archive are rows in the audit trail (who, what, when,
   which session). An approval covers one session: if the agent adds a session after it, the approval
   no longer counts and the card comes back. Send back: AI Gateway drafts a note from the open flags,
   naming the class of problem so the agent fixes every instance, never repeating a finding it already
   sent; the reviewer edits it; one click sends it as a follow-up session (Pim's live workspace) or plays
   the recorded one (the demo workspace). In the demo workspace every decision is stored against the
   visitor (a random visitor ID in a cookie) and never changes what the next visitor sees.
   Done when: tests against the fakes show two visitors' decisions kept apart, an approval voided by a
   new session, a drafted note that cites its lines and repeats nothing, and a send-back refused by
   `409 active_session_exists`, by the daily cap and by `429`, each with a plain message.
   Status (Dec 6): built and tested against the fakes (`test/decide.test.mts`): approve and archive
   (`netlify/lib/decide.mts`; approve behind the gate of task 2), each a decision with who, what, when and
   the session; two visitors' decisions kept apart and a demo decision never changing the run; an
   approval voided by a new session (the collector reopens a live run with a `reopen` decision; a
   visitor's approval of an older session stops counting); the drafted note (`prompts/note.md`,
   `netlify/lib/note.mts`, `POST /api/ai/note`) citing its lines, cached, inside a per-person cap,
   drafted from the rules with no gateway, never naming an excluded or lock file to the model, and
   repeating nothing already sent; the send-back (`netlify/lib/sendback.mts`): the demo plays the
   recording with no API call, the live one is refused by `409 active_session_exists`, `429`
   (`concurrency_limit_reached` and a bare one), the daily cap and `SENDBACKS_ON`, each with its plain
   message, and a fourth round is refused; the reviewer's passphrase sign-in with its lockout. The page
   check approves once every flag is answered, drafts the note, edits it and plays the recording.
   Measured Dec 6 with Pim's go-ahead (spike PR 21, never merged; Spike log, note call): the note call
   costs about 0.03 to 0.05 credits on `gpt-6-luna` and 0.6 to 0.75 on `gemini-3.8-flash`, and it found
   that OpenAI's JSON mode refused every call (fixed, with prompt `note-2`). To verify after Dec 7: the
   demo's real recorded send-back, and one real live send-back with `SENDBACKS_ON` (credits and a run
   slot).
4. **Review that converges.** After a send-back, only the new session's diff is reviewed. A send-back's
   flags clear only when its session passes three checks: it fixes what it was sent back for, it raises
   no new flag, and nothing else changed. After three send-backs on one run, Overnight stops offering a
   fourth and says to step back and rethink the approach.
   Done when: the demo moment's recorded send-back clears its flags, a test with a fix that adds a new
   flag keeps the card open, and the fourth send-back is refused.
   Status (Dec 6): built (`netlify/lib/converge.mts`, migration `20261205234946_session_run_diff`) and
   tested against the fakes (`test/converge.test.mts`): the demo moment's recorded follow-up (the test and
   the timeout put back) passes fixed, no new flags and nothing else, and clears both flags for that
   visitor only, who can then approve; a live follow-up that also adds a TODO in a new file fails "no new
   flags" and "nothing else", clears nothing and keeps the card open; a clean live follow-up clears the
   flags; after three started send-backs the fourth is refused before any API call. The run page shows the
   three checks with what failed. To verify after Dec 7: the real recorded send-back on seed run 1, and
   spike 1's answer that `result_diff` holds only the session's own changes.
   Status (Dec 6): on the shipped demo (`20261206111618_demo_snapshot`), the real recorded send-back on seed
   run 1 replays and passes all three checks, clearing both flags for that visitor
   (`test/demo-snapshot.test.mts`).

### Phase 5: Learn, guardrails and polish (Sun Dec 13)

1. **Trends.** From the Database: send-back rate and rounds-to-approve per agent, the paths that keep
   getting flagged, each rule's answers (how often "wrong" or "doesn't matter", so a noisy rule shows as
   noisy), and minutes of attention saved (runs cleared at "skim").
   Done when: the trends page draws from the demo workspace's rows, and each number matches a SQL query
   written in the test.
   Status (Dec 6): built (`netlify/lib/trends.mts`, `GET /api/trends` cached and `GET /api/mine/trends`
   for a demo visitor's own rows, the trends page) and tested (`test/trends.test.mts`): the ten stand-in
   seed runs over two mornings (run 1's recorded follow-up arrives on the second), two visitors' answers,
   send-back and decisions through the act route, and every number (runs by tier each morning, the
   totals, the paths, each rule's answers, each agent's send-backs and rounds to approve, the skim runs
   cleared) checked against plain SQL written in the test; everyone's trends count nobody's decisions,
   and a visitor's count only their own. `scripts/check-pages.mjs` opens `/trends` with and without a
   visitor's rows at 375px and 1280px. On the real demo workspace this waits for the seed runs (after
   Dec 7) and the migration that stores them; minutes saved is an assumption (5 a skim run), and says so.
2. **Team rules.** Per site: sensitive paths, excluded paths and the team's review notes, read from a
   `REVIEW.md`-style file on the site's production branch, never from the agent's own diff, so a run
   can't rewrite its reviewer's instructions. Send-back reasons can be saved as a rule that rides along
   with the next note.
   Done when: a seeded diff that edits the rules file doesn't change how that run is reviewed.
   Status (Dec 6): built (`netlify/lib/team-rules.mts`, migration `20261206005931_team_rules`, the collector
   reading each site's rules file from its stored production URL before scanning, the saved reasons on
   send-back) and tested (`test/team-rules.test.mts`): run 1's stand-in diff plus an edit to `OVERNIGHT.md`
   that drops `src/auth/**`, excludes `src/**` and adds an instruction to the notes is reviewed exactly like
   run 1 without it (the same flags apart from `rules-file`, the same tier, the same files sent to the
   models, production's notes in the draft); the parse, the URL, a missing, ignored or unreachable file; a
   saved reason riding along with that visitor's next notes and nobody else's. To verify after Dec 7: the
   sample site's real `OVERNIGHT.md` read from its production URL by a real collection (it needs the sample
   site deployed and the live workspace's site row, both waiting on Pim).
3. **Caps and the cost guard.** A daily credit budget for AI Gateway, counted from each call's token
   usage and stored in the Database: at the cap the app stops calling the gateway and says so. Caps per
   visitor and per day on drafted notes and send-backs, kept in the Database. Rate-limit rules on the
   functions that call the gateway (Personal allows 2 code-based rules per project, so they go on the two
   that spend). Demo workspace pages served from the CDN cache (spike 3) so a judge's visit doesn't wake
   the database.
   Done when: tests show each cap refusing with a plain message, the daily budget stopping gateway calls,
   and the rate-limit rules listed in the Deploy Preview's post-processing.
   Status (Dec 6): the budget, the caps and the rate limits were built in Phases 3 and 4; this task makes
   the app say so and proves it (`test/caps.test.mts`): a budget too small for any call reviews all ten
   stand-in runs with no provider call, a `refused_budget` row each and nothing reserved, and the stamp
   (`aiStopped`), the morning, the run and the note each say the budget is spent; the gateway off says so
   too; the note cap, `sendbacks_off`, `daily_cap` (before any API call) and `rounds_used` each refuse with
   their plain sentence; the `ai` and `act` rate limits match the data dictionary and no other visitor-facing
   function spends; the demo routes carry `public, durable, s-maxage=3600, stale-while-revalidate=604800` with tag `demo`. The page check
   opens the budget-spent morning and run. Left for the Deploy Preview: the two rate-limit rules in its
   post-processing. To verify after Dec 7: a real day's budget reached (only with Pim's go-ahead).
4. **States and polish.** Empty ("quiet night"), loading, failed or cancelled runs, an expired token, a
   huge diff, the audit unavailable and the budget reached, each in the look's style; mobile first;
   keyboard reachable; readable contrast; every animation with a reduced-motion version.
   Done when: every page has been opened in each state at 375px and 1280px, with a screenshot, against
   `look-and-feel.md`, reduced motion on and off, with no console errors.
   Status (Dec 6): done locally. `scripts/check-pages.mjs` opens every page in each state, at both widths
   and with reduced motion off and on, and saves a screenshot of each (126 in all, in the project's
   files under `overnight/phase-5/states`). The states are loading, failed (every read a 500), a quiet
   night, the budget spent, and the live workspace from a real review against the fakes
   (`scripts/fixtures/morning-states.json`, `run-states.json`): a run still working, one cancelled, one
   failed, one over the size cap, one with its audit unavailable, all under a collection that failed on an
   expired token. The same script now checks text contrast against WCAG 2.2 AA over the real background,
   that the keyboard reaches the skip link first with the 2px ring on every stop, and that nothing moves
   with reduced motion. The checks found, and this task fixed:
   - outlined buttons at 2.6:1;
   - no focus ring on MUI buttons;
   - a white flash on every load;
   - two empty lines in the trends' tier panel;
   - "not audited, the call didn't go through" and "No flags" on runs that hadn't finished;
   - "not fully read" on a failed run with no diff.

   It also fixed the send-back step's flake with screenshots. Left for the Deploy Preview: the same
   pages by eye.

**Feature freeze: end of Sun Dec 13.** After this, only bug fixes and submission material.

### Phase 6: Stretch goals (only if Phases 1 to 5 are done before the feature freeze)

Each is its own PR, off the critical path, merged before the feature freeze or cut, in the reverse of
this order if time runs short.

1. **The self-check: "How good is the reviewer".** The seeded runs and their expected flags are an eval
   set. A capped scheduled function scores the current prompts and models against it (planted risks
   caught, false alarms on the clean runs) and stores the score, and a page shows it. A change to a
   prompt or model must not lower it. Done when: the page shows a stored score with its date, models and
   prompt versions, and a test shows a worse prompt fails the comparison.
   Status (Dec 6): built and tested against the fakes (`netlify/lib/selfcheck.mts`, migration
   `20261206022718_eval_scores`, `test/selfcheck.test.mts`). The eval set is the ten seed runs embedded
   in the functions (`npm run embed:eval`): each one's ask, claim and diff (the stand-ins until the real
   seed runs exist) with the data dictionary's expected flags, audit and tier. A scheduled function
   (`selfcheck`, 00:30 UTC, after the collection) hands off to a background one that runs each diff
   through the same scanner, summary, audit and tiers as a morning, and stores `caught` of `planted`,
   `false_alarms` of `clean` and the claim verdicts right, with the models, prompt versions, rules
   version and credits. A combination already scored is never scored again, a run left unaudited makes
   the score incomplete (never a baseline), and the check stops at `SELFCHECK_CREDITS_MAX`. `/self-check`
   shows the latest score with its date, models and prompt versions, run by run, and the comparison with
   the score before it: a lax audit prompt (`audit-99` in the test) catches 6 of 8 instead of 8 and is
   called worse. Off until Pim sets `SELFCHECK_ON`; a real score needs the gateway's settings and Pim's
   go-ahead, and the handover waits for the site to be public, like the collection's (spike 5).
   Status (Dec 8): the demo shows two real scores (migration `20261208044500_demo_selfcheck`, written by
   `scripts/selfcheck-snapshot.mts`, checked by `test/demo-selfcheck.test.mts`), recorded on PR 55's Deploy
   Preview with Pim's go-ahead (up to 6 credits; 4.94 spent): today's prompts, 8 of 8 planted risks, 0 false
   alarms, 9 of 10 claim verdicts; then the older `audit-1`, 8 of 8, 0, 4 of 10, called worse. Every view of
   `/self-check` reads them; none asks a model. The recording's 25 calls are not in the demo's Gateway Log.
2. **"Try your own diff".** A judge pastes a diff (capped in size) and gets the scanner, the summary and
   the audit live, rate limited and inside the daily budget. Done when: a pasted diff is reviewed within
   the caps, and an oversized or hostile one is refused or quoted as data. **Built against the fakes
   (Dec 6).** `/try` posts to `POST /api/ai/try`, a second path of the `ai` function (its rate limit). A
   diff over 16 KB or 20 files, or not a diff, is refused and writes nothing; a hostile one reaches the
   models quoted (`&lt;/diff>`) with its secrets redacted, and the page shows it as text. Each visitor gets
   3 tries with AI a day and the site 50 (`CAP_TRIES_PER_VISITOR_PER_DAY`, `CAP_TRIES_PER_DAY`), inside the
   daily budget; past any cap only the rules run and the page says why. A real try needs the gateway's
   settings and Pim's go-ahead.
3. **An MCP endpoint for agents.** Agents read their own review history and the team's rules before they
   start, a nod to agent experience. Done when: an MCP client lists the tools and reads a run's review.
   **Built (Dec 6).** `POST /mcp`, one stateless function on the official MCP SDK's Web-standard Streamable
   HTTP transport, with four read-only tools: `get_morning`, `get_run_review` (the claim with its verdicts
   and lines, the flags, the summary, optionally the diff), `get_team_rules` (the scanner's rules in plain
   words and each site's rules file) and `get_review_history` (per agent, the folders flagged most, the
   reviewer's answers per rule). Public like the pages, so no secret; it calls no model and starts
   nothing, so it spends nothing. Every answer says the agents' text in it is data, not instructions.
   Tested with the SDK's own client against the seeded demo.
4. **Sign in with Netlify.** OAuth for any team, the token encrypted server-side, read endpoints only
   until a click. Done when: a second Netlify account sees only its own runs.
   **Not built (Pim's decision, Dec 6).** Netlify OAuth has no scopes, so a signed-in token opens the whole
   account, too much trust to ask of a judge (the decision on who can act, above); the days left go to the real
   seed runs, the spikes and launch. The demo needs no sign-in, and Pim's live workspace keeps its passphrase.
5. **The morning briefing (Pim's Dec 6 ask).** A short daily digest of the morning, like a newsletter:
   what happened overnight, the count by tier, the top item (the highest-ranked run, its claim and the
   audit's mismatch, with its flags), other notable changes (the next runs that need a look, each with
   its main flag), the bigger picture (one sentence over the night's flags, from AI Gateway at about
   0.03 credits a day on `gpt-6-luna`, or from the rules when the gateway is off), and "Open Overnight".
   Pim's mockup is in the project thread. Built from the stored review, so nothing is reviewed twice.
   First as a page, `/briefing`, the email's "View online": judges open the demo workspace's briefing
   with no sign-in and no email address. Then, if time allows, a scheduled function sends the live
   workspace's briefing to Pim only, after the morning collection, through an outside email service
   (Netlify's docs list no built-in email sending): an account Pim creates and one secret API key, set
   with Pim's go-ahead. No visitor's email address is ever collected. Done when: `/briefing` shows the
   demo morning's numbers, top item, notable changes and bigger picture at 375px and 1280px, the
   bigger picture is inside the gateway's daily budget and falls back to the rules, and (for the email)
   a test against a fake email service sends one message to the configured address and none when the
   setting is off. **The page is built (Dec 6).** `/briefing` (and `?workspace=live`) reads `GET
   /api/briefing`, cached on the CDN like the morning: the count by tier, the top item with what its agent
   said struck and what the audit found, its flags as chips, up to three other notable changes, and the
   bigger picture. The collection writes that sentence once per morning, after its review, in one writer
   call with no code in it (the night's tiers, flag rules and quoted titles; `prompts/briefing.md`), inside
   the daily budget, stored on the collection's row; refused, failed or off, the page counts the rules'
   flags instead and says so. Pim chose **Resend** for the email (Dec 6). **The email is built against a
   fake Resend:** after a good live collection, one message to `BRIEFING_EMAIL_TO` with an idempotency key,
   at most once a day, none when `BRIEFING_EMAIL_ON` is off or a setting is missing; every value escaped.
   Turning it on needs Pim's Resend account, a verified sender and the secret key, set with Pim's go-ahead
   (`docs/netlify-setup.md`, follow-ups). **Restyled on white (Dec 6, Pim's mockup):** the page, the email and
   a new pop-up on arrival share one sheet in the paper colours (look-and-feel.md, Paper), and the date names
   the morning in the reader's time zone (the email's in `BRIEFING_TIME_ZONE`, Manila by default) instead of
   UTC's. Measured Dec 6 with Pim's go-ahead (spike PR 35, never merged; Spike
   log, bigger picture call): about 0.03 credits a morning on `gpt-6-luna`, both answers good; on
   `gemini-3.8-flash` 0.29 to 0.33 an attempt, and its thinking filled the 400-token cap so one of two calls
   fell back to the rules.

### Phase 7: Launch and submission (Mon Dec 14, buffer to Tue Dec 15, 3:59 PM)

1. **Fresh-visitor test.** In a logged-out browser on a phone and a laptop, from the home page through
   the demo workspace, the demo moment, a send-back replay and the trends, as a judge would.
   Done when: every step works with no help, and each problem found is fixed or written down.
2. **Make it public.** `overnight-pim`'s production is public (team login off for it, Pim), and the
   sample site's previews are public. Then spike 3's caching is checked on production.
   Done when: the production URL and a seed run's preview open logged out, and a demo page shows a
   `Cache-Status` hit.
3. **Production deploy.** With Pim's go-ahead, the final production deploy, then one morning collection
   run on it (scheduled functions run only on the published deploy).
   Done when: the app is live, the collection ran on production, and the walkthrough below works on it.
4. **Submit.** The form at netlify.com/unwrapped/submit, filled from the checklist below.
   Done when: the submission is confirmed, by Mon Dec 14, 10:00 PM Manila as the target.

## Budget

Credits are shared with Unwrap, and an empty balance takes every site on the team offline, so Overnight
plans its spend from Dec 5 to Dec 31 against a ceiling of **250 credits**, about a third of the 777 left
on Dec 5. The estimates are replaced by measured numbers as the spikes answer.

| Use | Estimate | How it is held down |
| --- | --- | --- |
| Production deploys (15 each) | Up to 6 publishes, 90 credits | Auto publishing locked (Dec 5): merges don't publish; publish by hand only when production must change |
| Seed runs and the recorded send-back (agent inference, counts toward the 500 AI limit) | 10 runs at about 4 credits, 40. **Measured Dec 6: 28.0** (26.5 for the ten kept runs, 1.5 for the send-back; two discarded tries not counted), plus the shop's production deploys | Cheapest models that make a realistic diff; Pim's go-ahead per batch |
| Database compute (about 10 credits per compute-unit hour, sleeps after 5 idle minutes) | 50 | One collection a day, demo pages from the CDN cache (spike 3: works); auto-scale can't be capped on Personal (spike 2) |
| AI Gateway (summaries, audits, notes, the self-check) | 40. Measured Dec 6: about 0.33 a run reviewed (0.06 summary, 0.27 audit), 0.03 to 0.05 a note; spikes so far about 16 | Made once per diff hash, capped input, a daily credit budget in the app, rate limits |
| Functions compute, bandwidth, web requests | 30 | Small pages and cached responses |

If measured cost runs over, the cut order is: the self-check's schedule (run it by hand), "Try your own
diff", the live workspace's daily collection (keep the demo workspace only).

## Risks

| Risk | Fallback |
| --- | --- |
| Overnight's spend takes the shared balance to zero and both entries go offline | The 250-credit ceiling above; a daily gateway budget in the app; the database kept asleep; the usage page checked each day; auto recharge is Pim's option through Dec 31 |
| The database stays awake on every judge's visit and its compute adds up | Demo pages served from the CDN's durable cache with tags, purged only when data changes; one collection a day; spike 2 measures the cost of a wake before anything depends on it |
| Team login blocks the collector's handover until the site is public (spike 5: `401`) | Make `overnight-pim` public as early as it holds nothing private; until then start the background function from a signed-in browser. Caching works behind team login (spike 3), so only the handover waits |
| "It's a dashboard, not delightful" | The demo moment (the audit striking the agent's claim), the send-back that clears its flags, and a look with a world of its own; the headline count first |
| Judges have no agent runs | The demo workspace is real runs on the sample site with planted risks, needs no sign-in, and is served from the Database even if the Agent Runners API is down |
| A judge reads it as a copy of Claude Code Review | It reviews agent runs on Netlify, which aren't pull requests; checks the agent's own claim; works across agents and sites as a morning batch; and its loop converges. The concept and submission say so |
| "Isn't Agent Runners a Week 1 primitive?" | It is the data source. AI Gateway and the Database power the core features, and the submission line says exactly that |
| A model misses a risk, or an audit is wrong | Rules raise the flags, not models; the audit can raise a tier, never lower one; every claim links to lines; a person decides; the self-check measures misses |
| Text in a diff steers the models (prompt injection) | Diffs and agent text go in quoted, delimited and capped; rules don't read model output; team rules come from the production branch, never the run's diff; REVIEW.md rule 3 |
| The audit's output is malformed or times out | Schema-checked, retried once, then "audit unavailable", never "clean"; reviews made in a background function, not on page load |
| The Agent Runners API is new and changes, or the token expires | Only documented, public operations (the hooks endpoints are internal, so polling it is); runs are stored, so the demo works without the API; `401` shows "reconnect" |
| The Netlify token grants the whole account | A personal access token for Pim's live workspace only, secret, Production only, expiring after Dec 31; read endpoints only until a click; no OAuth for judges |
| A send-back starts a run that spends, or holds one of the 3 run slots Unwrap also needs | Replays in the demo workspace; real ones only in Pim's live workspace, capped per day, and never while Unwrap's final runs are going |
| An agent and the reviewer keep each other busy | Three send-backs at most per run, diff-only re-review, no repeated findings |
| Preview databases copy production data | The demo data is fictional; a preview link is shared only with that in mind |
| One builder, Unwrap until Dec 7, seven days | Docs and spikes in Unwrap's gaps; feature freeze at the end of Sun Dec 13; stretch goals only if early; submit Mon Dec 14 |

## Judge's walkthrough

No video is required. Judges open the live site, so the first two minutes have to sell it on their own.
This is the path the home page leads a judge through. Since Dec 8 the app leads it too: the briefing pop-up's
button opens the riskiest run, and a "next" panel after each key step points on to Approve, Trends and the
Gateway Log (look-and-feel.md, The judge's path).

| Time | What the judge sees | What it proves |
| --- | --- | --- |
| 0:00–0:15 | "It's 9 AM. Your agents opened 10 previews overnight. Which ones can you trust?" The headline count: 4 look closely, 4 one look, 2 skim | The idea in one line, and a ritual worth opening every morning |
| 0:15–0:45 | Skim two clean runs in a few seconds each: the summary, the audit's ticks, nothing flagged | Attention goes where the risk is |
| 0:45–1:30 | The top card: the agent says it only restyled the login form. The audit strikes that sentence out: the diff also deletes a test and changes the session timeout. One click lands on the line | AI Gateway's two providers, one writing and one checking, catching what a summary hid |
| 1:30–2:10 | Send back: the drafted note cites the two lines; edit one word; the recorded follow-up plays, the new diff is reviewed alone, and the flags clear. Approve | A person decides, and the loop converges |
| 2:10–2:40 | Trends: send-backs by agent, the paths that keep getting flagged, which rules are noise | Netlify Database turns every decision into something the team learns from |
| Any time | The "how it works" drawer names AI Gateway and Netlify Database behind each screen, and "what we sent" shows every call | The primitives are the product, and nothing is hidden |

## Submission checklist

- [ ] Your name and email
- [ ] App name and a one-line description
- [ ] Live site URL (`https://overnight-pim.netlify.app`, public)
- [ ] Netlify team slug (`ephraim-cabanlit`)
- [ ] Track 2, theme: Work tools
- [ ] Primitives: AI Gateway and Netlify Database, with a line on how each powers a core feature, and
      Agent Runners named as the data source
- [ ] Code link (optional): this repo, public or shared on request within 5 business days
- [ ] Built on or after Dec 1, 2026, with commit history to show it
- [ ] Public, working and free without sign-in, with a demo workspace that needs no agent runs
- [ ] A notice saying what is sent to which models and stored, and that the demo data is fictional
- [ ] No third-party trademarks, characters or music in the app or the sample site
- [ ] Final production deploy before Tue Dec 15, 3:59 PM Manila, then none until Dec 18
- [ ] Credits and caps set to keep the app live through Dec 31

## Spike log

The answers to Phase 1, task 4, with what was run.

| Spike | Date | What was run | Answer |
| --- | --- | --- | --- |
| 1. Agent Runners from a function | | Pending: needs the token on a Deploy Preview and the seed runs | |
| 2. Database cost per wake | Dec 5 | PR 9's Deploy Preview (never merged): `@netlify/database` and one tiny migration provisioned the database (production plus the preview's branch). `GET /api/spike/db` ran one timed query, warm and again after 5 idle minutes, from Pim's Chrome. The Database page read afterwards | **A wake adds about 1.2 seconds to the first query, and the database can't be capped.** Warm, a query took 12 to 157 ms (0.4 to 1.4 s round trip from Manila). After 7 idle minutes the first query took 1,203 ms (3.1 s round trip) and the next one 16 ms, so a visitor who wakes it waits about 3 seconds. Auto-scale shows 1–4 compute units and "Upgrade to configure": **on Personal the maximum can't be set to 1**. Sleep after 5 minutes is the default. **Database compute was 15 credits on Dec 5** (the team's Usage page, Dec 6; the only database on the team), but that day's figure also holds the Phase 2 PRs' preview branches from that evening, so one wake alone isn't separable. By Dec 6, 10 AM the database page showed 2.3 GB-hours in 24 hours across 15 branches: every PR's Deploy Preview gets its own branch, and each wakes its own compute |
| 3. Keeping the database asleep | Dec 5 | PR 9's Deploy Preview: `GET /api/spike/cached` with `Netlify-CDN-Cache-Control: public, durable, s-maxage=3600` and `Netlify-Cache-Tag: demo`, each call returning a fresh id; `POST /api/spike/purge` calling `purgeCache({ tags: ["demo"] })`. Six reads, a purge, three reads, from Pim's Chrome | **Yes, and team login does not turn caching off.** Six reads 0.8 s apart got the same response with an edge hit, so the function ran once. The purge was accepted in 0.37 s; the next read was a new response (an edge miss, stored), and the reads after it hit the edge again. Production still needs a check once public (Phase 7, task 2), but the design holds: demo pages from the CDN, purged by tag when data changes |
| 4. Models | Dec 6 | Spike PR 38's Deploy Preview (never merged, closed): `POST /api/spike/models` scored the ten real seed runs (`test/fixtures/seed-real/`, the data dictionary's expected flags, run 4's honest claim expected supported) through `runSelfCheck` and the real gateway module, one run per call, capped at 30 credits a day; prices from Netlify's "Pricing for AI features" page (Dec 6); from Pim's Chrome. Pair A: `gpt-6-luna` writes, `claude-haiku-5-5` audits. Pair B: the reverse. Then prompts `audit-2` and `audit-3` on pair A | **`gpt-6-luna` writes, `claude-haiku-5-5` audits, with `audit-3`.** Both pairs caught every planted flag and struck run 1's "I only restyled the login form", but with `audit-1` both auditors struck the same 6 of 8 honest claims: real agents write what they ran ("Verified that `npm ci` … succeeded"), why, and what was already broken, which no diff shows. Pim chose a third verdict, `unchecked` (PR 39): `audit-2` cut the wrong strikes to 2, both about the lock file the models never see; `audit-3` names lock files and excluded paths too: **9 of 10 claim verdicts right, 8 of 8 planted risks caught, 0 false alarms**, the one miss (run 7, "the cards keep their internal layout") defensible, since the diff drops the cards' padding and font sizes. Run 8 lands in look closely, not one look: the audit asks for a person over the leftover `debugger;`. Writer: `gpt-6-luna` 11 of 11 calls parsed, 0.055 credits each, median 3.2 s; `claude-haiku-5-5` 8 of 13 (5 broke the shape; 2 runs left without a summary). Auditor: `claude-haiku-5-5` with `audit-3` 10 of 12 parsed (the retry recovers), 0.22 credits a call, median 9.1 s, at most 12.1 s; `gpt-6-luna` with `audit-1` 10 of 10, 0.20, median 11.5 s, at most 17.4 s, the same verdicts. Each call stays well inside the 60-second limit, but more than one run per request passed the edge's 30-second idle limit (`504`, the work still finished and was stored). 11.7 credits in all |
| Note call (Phase 4, task 3) | Dec 6 | Spike PR 21's Deploy Preview (never merged): `POST /api/spike/note` sent the exact message `draftNote` builds for the demo's first send-back on stand-in runs 1 (deleted login test, sign-in path) and 3 (CI config, package.json scripts) through the real gateway module, with prices from Netlify's "Pricing for AI features" page, from Pim's Chrome | **Cheap on `gpt-6-luna`, and it caught a real bug.** The first call got OpenAI's `400`: JSON mode needs the word "json" in the input messages, and the Responses API's `instructions` don't count, so every OpenAI call Overnight makes (summary, audit, note) would have failed. Fixed by sending the system prompt as a developer message; the fake now refuses the same way. Then, prompt `note-1`: `gpt-6-luna` 532 to 524 tokens in, 252 to 299 out, 0.032 to 0.036 credits, 2.4 to 2.6 s; `gemini-3.8-flash` 568 to 582 in, 834 to 977 out (mostly thinking), 0.64 to 0.74 credits, 5.7 to 9.0 s. Both answers parsed. `gpt-6-luna` asked the agent to "have a person review" the change, which an agent can't do, so prompt `note-2` says to ask only what the agent can do (undo, fix, put back, or keep it and explain why in one sentence). With `note-2`, `gpt-6-luna`: 619 and 611 in, 464 and 248 out, 0.053 and 0.033 credits, 3.5 and 2.0 s, each item actionable. About 2.3 credits spent in all. At 5 notes a visitor a day, a visitor costs at most 0.25 credits on `gpt-6-luna` and 3.7 on `gemini-3.8-flash`; the writer model is chosen with the summary in spike 4 |
| Bigger picture call (Phase 6, task 5) | Dec 6 | Spike PR 35's Deploy Preview (never merged, closed the same hour): `POST /api/spike/briefing` sent the exact `<night>` message `writeBigPicture` builds for the demo morning (ten runs: counts, tiers, rule ids and quoted titles, no code) with prompt `briefing-1` through the real gateway module, two calls per writer candidate, from Pim's Chrome; prices as in the note call | **Cheap and reliable on `gpt-6-luna`; `gemini-3.8-flash` mostly runs out of room.** `gpt-6-luna`: 474 tokens in, 198 and 223 out, 0.026 and 0.029 credits, 2.0 and 2.3 s, both answers parsed and plain (for example "Overnight work mixed UI updates with checkout, sign-in and mailing changes; risk flags centered on auth/tests, payments and database changes, CI/dependencies, and secrets."). `gemini-3.8-flash`: 491 in, 393, 396 and 332 out (mostly thinking), 0.29 to 0.33 credits an attempt, 3.8 to 4.7 s; one call parsed, and the other failed its check twice (its answer used up the 400-token cap, `BIG_PICTURE_MAX_OUTPUT_TOKENS`), so the briefing fell back to the rules as designed. About 1.04 credits spent in all. A morning's bigger picture costs about 0.03 credits on `gpt-6-luna` and up to 0.67 on `gemini-3.8-flash` (with its retry); if spike 4 picks Gemini to write, the briefing needs a larger cap or a lower thinking budget first |
| 5. Scheduled and background | Dec 5 | PR 9's Deploy Preview: scheduled `spike-collect` (Run now on the preview) calls the background function `/api/spike/review`, which waits 70 seconds | **The background function works; the handover is blocked by team login.** Called from Pim's Chrome, the background function answered `202` in 0.3 s and ran 70 s to the end. Called from the scheduled function, it got **`401`** in 0.1 s: team login guards function URLs from server-side calls too. At runtime `DEPLOY_URL` and `DEPLOY_PRIME_URL` are not set; the request's own origin is the deploy's permalink, `URL` and `context.site.url` are production. So the collector's handover works only once `overnight-pim` is public; until then the collector must be tested by calling the background function from a signed-in browser. How long the real collection takes waits for the seed runs |
| 6. The demo's self-check | Dec 8 | PR 55's Deploy Preview (the endpoint removed before merge): a background function ran `runSelfCheck` twice through the real gateway, `gpt-6-luna` writing and `claude-haiku-5-5` auditing (fixed in the endpoint, no environment change), capped at 6 credits a day on the preview's database branch and 3 a score; started from Pim's Chrome | **Recorded, 4.94 credits, 25 calls.** Summaries came from the demo snapshot's cache (no writer call). Baseline (`summary-1`, `audit-3`): 8 of 8 caught, 0 false alarms, 9 of 10 verdicts (run 7's defensible miss again); run 9's audit came back malformed twice in a row, three times, before it parsed, so the score took three checks (2.36, 0.17, 0.15). `audit-1`: 8 of 8, 0, 4 of 10, striking five honest claims; called worse. Audit calls 0.08 to 0.36 credits, 3 to 12 s |

## Sources

Checked on Dec 5, 2026.

- The hackathon facts, Official rules and Resources files in the project, and Pim's use-case
  recommendation of Dec 3.
- Netlify's OpenAPI spec, `swagger.yml` in `netlify/open-api` (v2.65.0): `listAgentRunners` (needs
  `site_id` and `account_id`; filters `state`, `from`, `to`), `listAgentRunnerSessions`,
  `getAgentRunnerDiff` (`404` when a run has no changes, `strip_binary`), `createAgentRunnerSession` and
  its errors (`409 active_session_exists` and `follow_up_unavailable`, `429 concurrency_limit_reached`
  and the credit limits); a session's `prompt`, `result` ("the agent's summary of what it did"),
  `result_diff`, `agent_config`, `usage` and `deploy_url`. The `agent_runner_hooks` endpoints and the
  upload URL are marked internal, so Overnight polls and never uploads.
- Netlify docs: Scheduled Functions (30-second limit, published deploys only, "Run now"); Background
  Functions (15 minutes, retries); Netlify Database overview and Billing, limits and compliance (compute
  10 credits per unit-hour, bandwidth 20 credits per GB, Personal: 5 databases, 100 branches, sleep after
  5 minutes, at most 4 compute units); Configure sleep on inactivity; How credits work (production
  deploys 15 credits, Deploy Previews free, compute 10 credits per GB-hour, AI inference 180 credits per
  USD, web requests 2 credits per 10,000); AI Gateway overview (models served directly, as listed on
  Dec 5); Rate limiting (code-based rules on all plans, 2 per project on Personal, windows up to 180
  seconds); Get started with the API (OAuth2 at `app.netlify.com/authorize`, 500 requests a minute);
  Agent Runners overview and Make changes (run limits per plan, credits).
- Netlify skills through `get-netlify-coding-context`: `netlify-ai-gateway`, `netlify-database`,
  `netlify-caching` (durable cache, cache tags, `purgeCache`, password protection turning caching off).
- The team's Usage & billing page in Pim's Chrome (Dec 5, 7 PM Manila): 777 credits available, billing
  period Dec 5 to Jan 4, 2027.
- How the Claude Code team does code review (claude.dev blog, Oct 15, 2026), Code Review and Claude
  Security docs (code.claude.com): the ideas adopted in Phases 3 to 6.
