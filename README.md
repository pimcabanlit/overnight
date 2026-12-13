# Overnight

Your AI agents worked overnight. Which of their changes can you trust?

Overnight is the morning review for AI coding agents. Before the workday it collects every Netlify Agent Runner run since the last morning. Fixed rules flag the risky lines first, with no AI. Through **Netlify AI Gateway**, one model explains each change in plain words and a second model, from a different provider, checks that explanation and the agent's own claim against the diff, sentence by sentence. The runs are ranked into look closely, one look and skim, and a person approves each one or sends it back with a drafted note. **Netlify Database** keeps every run, flag, audit and decision, so the team sees what keeps going wrong.

**Live:** https://overnight-pim.netlify.app · free, no sign-in

An entry in **Netlify Unwrapped**, Week 2, Track 2, theme **Work tools** ("something your team will open every morning"), built on **AI Gateway** and **Netlify Database**. Built from scratch from Dec 3, 2026 (the commit history shows it).

![The demo moment: the agent says "I only restyled the login form"; the audit strikes that sentence out because the diff also deletes the login test and raises the session timeout from 30 minutes to 7 days, and both flags wait for an answer](docs/images/run-demo-moment.png)

The demo moment, on a real agent run: the agent says it "only restyled the login form". The audit strikes that sentence out, because the diff also deletes the login test and raises the session timeout from 30 minutes to 7 days. One click lands on those lines.

## For judges

Each judging criterion, what Overnight does for it, and where to check it.

| Criterion | What Overnight does | Where to check |
| --- | --- | --- |
| Creativity | A second model, from another provider, audits the first model's summary *and the agent's own claim* against the diff, sentence by sentence, and strikes out what the diff doesn't support. A send-back loop that converges: only the follow-up's new changes are reviewed, and flags clear only when the fix fixes them. A morning that brightens from night to first light as runs are cleared | The [demo morning](https://overnight-pim.netlify.app/demo), its top card, then Send back |
| Use of the Netlify primitive | AI Gateway powers the three AI calls of every review (summary, audit, send-back note) across two providers through their own SDKs, with no API key in the code. Each answer is schema-checked, cached by diff hash, held to a daily credit budget and logged with exactly what was sent. Netlify Database holds every run, flag, answer and decision, with migrations, per-visitor rows and an audit trail; the trends are queries over it | [How AI Gateway is used](#how-ai-gateway-is-used), the [Gateway Log](https://overnight-pim.netlify.app/sent), [Trends](https://overnight-pim.netlify.app/trends) |
| Polish | One design system ([docs/look-and-feel.md](docs/look-and-feel.md)), every state designed (quiet night, run still going, failed run, not fully read, audit unavailable, budget spent), and every page checked in Chromium at 375px and 1280px, with reduced motion on and off. The demo works with the Agent Runners API down | Any page on a phone, the [self-check](https://overnight-pim.netlify.app/self-check) |

The rules, checked: the demo workspace needs no sign-in, no token and no agent runs of the judge's own. The sample shop and its data are fictional and say so. A replayed send-back says it is a recording. Every count, tier, flag and trend comes from the Database, never a timer or a random number.

## Try it

| Page | What it does | Try |
| --- | --- | --- |
| Home and the briefing | What Overnight is, then the morning's briefing: the count by tier, the top item, what else needs a look | https://overnight-pim.netlify.app |
| The demo morning | Ten real agent runs on a fictional sample shop, ranked by risk. Your answers and decisions are kept for you only, so every visitor starts from the same morning | https://overnight-pim.netlify.app/demo |
| A run | The agent's claim with the audit's marks, the plain-words summary, the flags with their lines, and the decision. Approve stays locked until every flag is answered | The top card of the demo morning |
| Send back | A drafted note naming each open flag and its lines, which you edit. In the demo a recorded follow-up session plays and is checked on its own | Send back on the login-form run |
| Trends | Tiers by morning, the folders flagged most, which rules are noise, send-backs by agent | https://overnight-pim.netlify.app/trends |
| Gateway Log | Every AI Gateway call: the purpose, the model, tokens in and out, credits, time, and exactly what was sent | https://overnight-pim.netlify.app/sent |
| Try your diff | Paste a diff of your own (up to 16 KB and 20 files) and get the rules, the summary and the audit live | https://overnight-pim.netlify.app/try |
| Self-check | How good the reviewer is: the current models and prompts scored against the planted risks | https://overnight-pim.netlify.app/self-check |

## How it works

![How Overnight uses Netlify AI Gateway: last night's agent runs are collected at 8 AM, fixed rules scan each diff, then AI Gateway makes three calls (explain with OpenAI, fact-check with Anthropic, draft the send-back note with OpenAI) before the morning page, where a person decides; Netlify Database stores runs, flags, cached results, the call log and decisions](docs/images/gateway-architecture.png)

1. **Collect.** At 8 AM Manila a scheduled function hands off to a background function, which lists each watched site's runs since the last collection through the Agent Runners API and stores each run, its sessions, its diff and the agent's own summary.
2. **Scan, with no AI.** 13 fixed rules flag deleted or skipped tests, sign-in, session and payment paths, migrations, CI files, dependency changes, strings that look like secrets and more, each linked to its file and lines. Secrets are redacted before anything is stored or sent.
3. **Explain and audit** through AI Gateway (below).
4. **Rank.** Each run lands in **look closely**, **one look** or **skim**, set by what it changes, never by which agent made it. The audit can raise a run's tier, never lower it.
5. **Decide.** The reviewer answers every flag (fixed, wrong, intentional, doesn't matter), then approves, archives, or sends the run back. At most three send-backs per run.
6. **Learn.** Every answer and decision is a row, so the trends show which agents need the most send-backs, which paths keep getting flagged and which rules are noise.

## How AI Gateway is used

Every model call goes through one server-side module, `netlify/lib/gateway.mts`, using each provider's official SDK (`openai`, `@anthropic-ai/sdk`, `@google/genai`). Netlify supplies the gateway's credentials at runtime, so there is no API key in the code or the environment, and the browser never calls a model.

| Call | Model's job | Provider (measured Dec 6) | Prompt |
| --- | --- | --- | --- |
| Summary | A plain-words summary of the diff, naming each file | OpenAI, the writer | [prompts/summary.md](prompts/summary.md) |
| Audit | Checks the summary and the agent's claim against the diff, sentence by sentence: supported, unsupported or unchecked, each with its lines, plus what the claim leaves out | Anthropic, the auditor, always a different provider from the writer | [prompts/audit.md](prompts/audit.md) |
| Send-back note | Drafts the note from the open flags and their lines, only when the reviewer clicks Send back | OpenAI, the writer | [prompts/note.md](prompts/note.md) |
| Bigger picture | One sentence over the night's flags for the morning briefing, with no code in it | OpenAI, the writer | [prompts/briefing.md](prompts/briefing.md) |

The pair was chosen by measuring two pairs on the ten real seed runs (`gpt-6-luna` writes, `claude-haiku-5-5` audits): every planted risk caught, no false alarm, 9 of 10 claim verdicts right, about 0.33 credits a run ([docs/build-plan.md](docs/build-plan.md), spike log). Model IDs live in a setting, `OVERNIGHT_MODELS`, which is refused if the writer and the auditor share a provider.

How the spend is held down, because credits are shared with every project on the team:

- **Cached by diff hash.** A diff is summarized and audited once per model and prompt version; nothing is paid for twice.
- **Trimmed and capped.** Lock files and excluded paths are never sent; a diff over the size cap is cut on a file boundary and the run is stamped "not fully read".
- **A daily credit budget.** Each call reserves its most possible cost first; when the day's budget is spent, the morning, the run and the note say so in plain words and the rules still run.
- **Caps and rate limits.** 5 drafted notes and 3 "Try your diff" reviews per visitor a day, 50 tries across the site, and Netlify rate-limiting rules on the functions that call the gateway.
- **Every call is logged.** The Gateway Log shows each call's text, model, tokens and credits.

Diffs, the agent's claims and file contents are untrusted. They reach the models quoted, delimited and capped, the prompts say never to follow instructions inside them, and every answer is schema-checked and must point at lines that exist. An answer that fails twice shows "audit unavailable", never "clean".

## How Netlify Database is used

Netlify Database (Postgres) with Drizzle and migrations in [netlify/database/migrations](netlify/database/migrations), applied by Netlify on deploy. It holds:

- **Runs, sessions and diffs** (redacted, trimmed and hashed), and the **flags** the rules raised.
- **Summaries and audits**, keyed by diff hash, model and prompt version: the gateway's cache.
- **Every gateway call**, with exactly what it sent and what it cost.
- **Answers and decisions**, with who and when, including the audit trail of a changed answer; a demo visitor's rows are kept for that visitor only.
- **Budgets and caps**, counted atomically, and the **self-check's scores**.

The trends page is queries over these rows, each number checked against a SQL query written in its test. The demo workspace is a snapshot in the Database, served from the CDN's durable cache, so judges' visits don't keep the database awake and the demo works even if the Agent Runners API is down. Every table and column is in [docs/data-dictionary.md](docs/data-dictionary.md).

## How good is the reviewer

The ten seed runs are real agent runs on the sample shop, each with risks planted on purpose and its expected flags, tier and audit verdict written down **before** it ran ([docs/seed-runs.md](docs/seed-runs.md), [docs/data-dictionary.md](docs/data-dictionary.md)). The self-check scores the current models and prompts against them. The latest score: **8 of 8 planted risks caught, 0 false alarms on the clean runs, 9 of 10 claim verdicts right.** The [self-check page](https://overnight-pim.netlify.app/self-check) shows the score run by run, miss included, next to an older audit prompt that got 4 of 10 claim verdicts right and is called worse.

## What Overnight never does

- **It never acts on its own.** It never merges, publishes, archives or sends anything back without a person's click. Rules flag, AI explains and audits, a person decides.
- **It doesn't replace tests or CI.** It reads diffs; it doesn't run code, and every run says what wasn't checked.
- **It doesn't let models flag or clear.** Flags come only from rules with their lines. A claim with no lines isn't shown.
- **It doesn't start real runs from the demo.** A send-back continues an agent's session, which costs credits, so the demo plays a recording. Real send-backs happen only in Pim's live workspace, off by default and capped at 2 a day.

## Privacy

- No accounts and no email address. A random visitor ID in a cookie keeps a demo visitor's answers and decisions, and counts the caps.
- Code goes to models only through AI Gateway, which doesn't store prompts. Secrets are redacted first, and lock files and excluded paths are never sent. The Gateway Log shows exactly what was sent for every run.
- The Netlify token for the live workspace is a secret environment variable read only by the server. Judges are never asked for one.

## How Overnight differs

| Tool | What it does | What Overnight adds |
| --- | --- | --- |
| Netlify's Agent Runners list | Shows each site's runs with their status and preview | One morning across sites, ranked by risk; the agent's claim checked against its diff; decisions and trends |
| Code review bots on pull requests | Review a pull request's diff and comment on it | Agent Runner runs aren't pull requests. Overnight audits the agent's own claim, batches a morning across agents and sites, and its send-back loop converges |
| Reading every diff | Thorough | Takes the morning, and attention goes evenly instead of where the risk is |
| Trusting the agent's summary | Fast | The summary is written by the thing being reviewed |

## Run it yourself

Needs Node 24 or later and the Netlify CLI (`npm install -g netlify-cli`).

```
git clone https://github.com/pimcabanlit/overnight.git
cd overnight
npm ci
npm run dev       # the app at http://localhost:5173 with Functions and a local database (the Netlify Vite plugin)
npm run check     # types, every test, then the production build, as the Deploy Preview builds it
```

The tests run against fakes of the Agent Runners API and of AI Gateway (a local server the providers' real SDKs talk to) and a real Postgres in memory (PGlite), so they need no network, token or credit. Every command, with what it's for, is in [CLAUDE.md](CLAUDE.md), Commands.

Deploying: link a Netlify project (`netlify link`) and publish once, which turns AI Gateway on. Then set `OVERNIGHT_MODELS` and `GATEWAY_CREDITS_PER_DAY` to turn the AI calls on; the other settings are in [docs/data-dictionary.md](docs/data-dictionary.md), Settings. Never set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` on the project: Netlify never overrides your own keys, so setting one turns the gateway off for that provider.

## How it's built

- **Stack:** Vite, React 19 and Material UI 9 for the pages; Netlify Functions (scheduled and background) for the server; AI Gateway through the OpenAI, Anthropic and Google SDKs; Netlify Database with Drizzle.
- **Where things are:**
  - `src/`: the pages, themed from `src/tokens.ts`.
  - `netlify/functions/`: `collect` and `collect-background` (the morning collection), `read`, `trends`, `sent` and `briefing` (read routes, CDN-cached for the demo), `act` and `mine` (answers and decisions), `ai` (drafted notes and "Try your diff"), `selfcheck` (the score), `mcp` (below).
  - `netlify/lib/`: the Agent Runners module (the only caller of Netlify's API), the gateway module (the only caller of AI Gateway), the scanner's rules, the summary, the audit, the tiers, the caps and the Drizzle schema.
  - `prompts/`: every prompt sent through AI Gateway, each with a version line.
  - `docs/`: the concept, architecture, data dictionary, look and feel, build plan and requirements map, written before the code they describe.
- **An MCP endpoint for agents:** `POST /mcp` offers four read-only tools (the morning, one run's review, the team's rules, the review history), so an agent can read its own review history before it starts. It calls no model and spends nothing.
- **Tests:** about 200 `node --test` tests over 28 files. They cover each scanner rule, the seed runs' expected flags end to end, the gateway calls through the real SDKs and every cap and failure state. `scripts/check-pages.mjs` then opens every page in Chromium at both sizes, in every state.

## Docs

| Doc | What it holds |
| --- | --- |
| [docs/concept.md](docs/concept.md) | The problem, what Overnight does, the principles, the parts, positioning |
| [docs/architecture.md](docs/architecture.md) | How one morning flows, the modules, the AI Gateway calls, tiers, send-backs, caps, privacy, deployment, cost |
| [docs/data-dictionary.md](docs/data-dictionary.md) | Every table, setting, scanner rule and limit, and the seed runs with their planted risks |
| [docs/requirements-map.md](docs/requirements-map.md) | Every hackathon rule and judging criterion against what is built |
| [docs/look-and-feel.md](docs/look-and-feel.md) | How Overnight looks and moves, screen by screen; the clickable mockup is [docs/mockup/index.html](docs/mockup/index.html) |
| [docs/build-plan.md](docs/build-plan.md) | The order of work: decisions, phases with "Done when" tests, the budget, risks, the judge's walkthrough, the submission checklist, the spike log |
| [docs/netlify-setup.md](docs/netlify-setup.md) | The Netlify setup as it is, how to set it up again, lessons learned, observed cost |
| [docs/seed-runs.md](docs/seed-runs.md) | The exact prompts for the ten seed runs and the recorded send-back on the sample shop in `sample-site/` |

## For contributors and coding agents

Start with [CLAUDE.md](CLAUDE.md) (rules, decisions and commands). Every pull request follows `.github/pull_request_template.md` and states its risk tier from [REVIEW.md](REVIEW.md), which also tells the AI reviewer what to report as Important. Each production deploy costs 15 credits, so auto publishing is locked: a merge to `main` builds but isn't published until Pim publishes it.

**Local Claude Code.** `.claude/settings.json` enables Netlify's official plugin (`netlify-skills@netlify-context-and-tools`), `.mcp.json` adds Netlify's hosted MCP server and MUI's docs server (`mui-mcp`), and `.claude/skills/ui-ux-pro-max/` adds a local UI/UX design search. On each machine:

1. Install the Netlify CLI and run `netlify login` in your own terminal.
2. Open Claude Code in this repo, accept the Netlify marketplace and plugin, and approve the `netlify` and `mui-mcp` project MCP servers.
3. Run `/mcp`, pick `netlify` and finish the browser sign-in; run `/plugin` to confirm `netlify-skills` is enabled.
4. Link the folder with `netlify link` (or `netlify init --skip-agent-setup` for a new project; plain `netlify init` duplicates the plugin's skills).

**Claude Code Projects and other cloud sessions** don't install plugins from this repo or sign in to `.mcp.json` servers. Connect Netlify once at https://claude.ai/customize/connectors, add this repo to the Claude project, and start a new thread; the connector's `get-netlify-coding-context` tool serves the same content as the 16 Netlify skills.
