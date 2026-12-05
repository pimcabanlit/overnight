# REVIEW.md: instructions for the AI reviewer

Overnight is a morning review of what AI coding agents did overnight, for Netlify Unwrapped, Week 2
(work tools). A scheduled function pulls Netlify Agent Runner runs and their diffs into Netlify
Database; deterministic rules flag risky lines; through AI Gateway one model summarizes each diff and a
second model from another provider audits the summary and the agent's own claim; a reviewer approves,
archives or sends a drafted note back to the agent. Read `CLAUDE.md` (the guardrails, the Agent Runner,
AI Gateway and Database rules) and the docs in `docs/` first (`architecture.md`, `data-dictionary.md`,
`build-plan.md`, and `look-and-feel.md` for any change to a page, once they exist). Review the diff
against them. Be short and specific.

The site is public and free for anyone to use until Dec 31. Every AI Gateway call and every send-back
spends credits from a team balance that also keeps the sites online, Unwrap's included, and the team's
AI Credit Usage Limit does not cap AI Gateway. Signed-in teams hand Overnight a Netlify token and their
code. Diffs are written by agents and by anyone who can push to a repo. Judges read the live site and
may read this repo. Many rules below exist for those reasons.

## Report as Important

These are the failures that matter here. Any instance is **Important**, never a nit.

1. **Secrets.** A Netlify personal access token, an OAuth client secret, a session or encryption key,
   a database connection string (`NETLIFY_DB_URL`), `NETLIFY_AI_GATEWAY_KEY` or any provider key in
   code, config, `netlify.toml`, migrations, tests, seed data, prompts, docs, screenshots or workflow
   files; anything from `.netlify/`; `.gitignore` loosened for `.env*` or `.netlify/`. A secret
   reaching the browser: a `VITE_`-prefixed variable, a response body, a redirect, an error message or
   a source map. A token, a full request header or a session cookie written to a log or the database
   unencrypted. A diff's lines that look like secrets sent to a model or stored without redaction.
2. **Spend without a limit.** A path that calls AI Gateway without the per-visitor daily cap, a
   rate-limiting rule on the function and the diff-hash cache; a diff sent untrimmed or past the size
   cap; a send-back (a new agent session) started without the reviewer's click, a cap and a check for
   the team's run slots; a retry, poll or queue loop without a bound or back-off; a cap, a model or a
   size limit raised or removed without the PR saying so; a model ID written outside settings; a test
   or CI job that calls the real AI Gateway or Agent Runners API instead of a fake; setting
   `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` or a `*_BASE_URL`, which turns the gateway
   off.
3. **Untrusted text steers a model or the page.** Diffs, file contents, commit messages, the agent's
   own summary, `current_task`, a session's `result`, reviewer notes and anything read from a URL are
   data. Report a path where any of it goes into a prompt as instructions rather than quoted,
   delimited and length-capped data; where the audit's verdict or a flag can be changed by text in the
   diff; where any of it is put into HTML with `innerHTML`, `dangerouslySetInnerHTML`, `eval`,
   `new Function` or a template string without escaping; or where a function fetches a URL that came
   from the request instead of from the Agent Runners API's own response.
4. **The trust features.** A flag raised by a model instead of a rule; a flag or audit mark without a
   link to its lines; a run marked "safe to skim" when it has a flag; a diff over the size cap shown
   without "not fully read"; the "what we sent" log missing a call or showing something other than
   what was sent; code that merges, publishes, archives or sends back without a person's click; a
   decision stored without who made it and when.
5. **A team's data and access.** A signed-in team's runs, diffs, summaries or decisions readable by
   another visitor or team (every query filtered by the owner); a Netlify token used for anything but
   the read endpoints until the user clicks an action; a token kept longer or in more places than the
   privacy notice says; the privacy notice removed or no longer true; excluded paths sent to a model;
   personal data in logs or error messages.
6. **Database and migrations.** An applied migration edited, renamed or deleted; a migration that
   sorts before an applied one; a drop or rename that breaks the code still running during a deploy
   (expand, migrate, contract); `drizzle-kit push` or `drizzle-kit migrate` against a Netlify-hosted
   database; DDL or production data changes made outside a migration file; SQL built with
   `sql.raw`, `sql.unsafe` or string concatenation from request data; a write with no size or count
   bound.
7. **Netlify config and live state.** A `netlify.toml` change that drops the `$schema` line or uses a
   key the schema doesn't list; a header change that loosens framing, content security or caching of
   private pages; a redirect or rewrite that exposes a function or a private route; a public function
   that writes, calls a model or starts work without input validation and a rate limit; CORS that lets
   any origin call such a function. A script, workflow or code path that runs `netlify deploy --prod`,
   `netlify create`, `netlify agents:create`, `netlify env:set` or a database reset: those need Pim's
   go-ahead each time (`CLAUDE.md`).
8. **Undocumented Netlify surfaces.** A call to an Agent Runners operation the OpenAPI spec marks
   internal; a call to `api.netlify.com` outside the one module that wraps it; `curl` to
   `api.netlify.com` or `netlify api` in scripts or docs; a raw `fetch()` to the gateway instead of a
   provider SDK; a fact about a Netlify API, limit or config key with no source in a skill, the docs or
   the spec.
9. **Swallowed errors.** A `429` (`concurrency_limit_reached`, `ai_credit_limit_reached`, the
   gateway's rate limit), `401` from an expired token, `409` (`active_session_exists`), `403`, a run in
   `error` or `cancelled`, or a model call that times out, that the code drops so the page shows a
   stale or empty card with no reason. More generally, a bare `catch {}` or a `.catch()` that drops an
   error without showing or logging it; a deliberate ignore needs a comment saying why.
10. **Fake signals.** Anything the page shows as real that isn't: a count, ranking, flag, audit mark,
    trend or "working" state driven by a timer, a random number or a fixed script instead of the
    database and the run's state. The demo workspace replays recorded data, and must say so where it
    replays a send-back.
11. **Demo-only code paths.** A run ID, site ID, team ID or name written into logic instead of read
    from settings or data; code that branches on the demo workspace beyond the documented switch; a
    page that works only for the demo. Seed data itself is fine.
12. **Docs that lie.** `CLAUDE.md`, `README.md`, `REVIEW.md` or a file in `docs/` stating commands,
    files, endpoints, tables, columns, settings, caps, rules, decisions, statuses or checklist items
    that the diff makes untrue; a task the diff finishes whose status in `docs/build-plan.md` isn't
    updated; a spike answered without its row in the spike log; a table, column, setting or limit
    changed without `docs/data-dictionary.md`; a rule's status changed without its row in
    `docs/requirements-map.md`.
13. **Real or unsafe content.** A real person's or company's code, name or data in seed runs, tests,
    docs or screenshots (the demo is fictional); third-party trademarks, logos or characters in the
    app (hackathon rules).
14. **Dependencies and license.** Changes to `package.json` or a lockfile not asked for in the PR; a new
    framework, external service, model provider or paid plan not flagged; code copied in from
    elsewhere, including from Pim's other projects (Unwrap, Qorren, Kako); a license file added or
    changed.

## How to report

- Every finding gives `file:line` evidence and one sentence on the input or sequence that makes it
  fail. Don't infer a bug from a name.
- At most **3 nits** per review. Skip formatting and style that a linter or formatter already
  enforces.
- Never repeat a finding already posted on this PR. A mistake made in several places is **one**
  finding listing every location.
- A bug that exists on the base branch and is not made worse by the diff is labelled
  **Pre-existing**. Report it, but it does not block the PR.
- Model calls can't be tested in CI: they cost credits. If the diff changes a prompt in `prompts/`,
  the scanner's rules, or the code that calls the gateway or starts a send-back, check the PR pastes a
  measured call (models, tokens or credits, time, and the result on the seeded diffs). If not, that is
  Important.
- Don't restate what the diff does; the author knows.

## Skip

Lock and generated files (`package-lock.json`, `node_modules/`, `dist/`, `build/`, `.netlify/`,
`coverage/`) and recorded API fakes. Read seed data only to check it for secrets, real people and
third-party content (rules 1 and 13) and for IDs that logic depends on (rule 11).

## Risk tiers

The tier is set by what the change touches, not by who wrote it. The **highest tier touched wins**.
When unsure, go **one tier up**. Every PR states its tier and the file that set it. Most paths below
don't exist yet; the tier follows what the code does, wherever it lands.

| Tier | What the change touches | Pim before merging |
|---|---|---|
| **High** | Code that calls AI Gateway or the Agent Runners API, and the modules that wrap them; prompts in `prompts/`; the scanner's rules; caps and rate limits; sign-in, tokens, sessions and anything that reads them; queries that filter by team; migrations in `netlify/database/migrations` and the Drizzle schema; the privacy notice; `netlify.toml`, headers, redirects and edge functions; scheduled and background functions; `package.json` and lockfiles; `.github/`; `.claude/`, `.mcp.json`; `.gitignore`, `.env.example` | Read the whole diff and the pasted evidence, and run `/security-review`. A prompt, scanner, gateway or send-back change also needs a measured call (with Pim's go-ahead if it spends credits), with the result in the PR. |
| **Medium** | `CLAUDE.md`, `REVIEW.md`, `README.md`, `docs/`, the app's pages and components, read-only functions, seed data, tests | Read the summary, the evidence and the review findings. A screen change needs a screenshot at 375px and 1280px from the Deploy Preview. |
| **Low** | Wording-only doc fixes (typos, links), comments, new tests that touch no code under test | Merge once the Deploy Preview builds. |

`CLAUDE.md` and `REVIEW.md` are never below Medium. Removing a cap, a rate limit or a trust feature is
High, wherever it lands.

## Summary

Start the summary with the risk tier, the file that set it and the count, for example
`High (netlify/functions/summarize.mts) · 2 Important, 1 nit`, then the findings. If there are none,
write exactly `No issues found.` after the tier.
If the PR states a lower tier than the table gives, say so first, with the file that sets it.
