# Overnight

Morning review of what AI coding agents did overnight: rules flag the risky lines, one model explains each diff, a second model checks the agent's claims, and a person approves, archives or sends it back. Netlify Unwrapped hackathon, Week 2 (work tools), on AI Gateway and Netlify Database. See `CLAUDE.md` for the rules Claude follows here.

## Docs

| Doc | What it holds |
|---|---|
| [docs/concept.md](docs/concept.md) | The problem, what Overnight does, the principles, the parts, positioning |
| [docs/architecture.md](docs/architecture.md) | How one morning flows, the modules, the AI Gateway calls, tiers, send-backs, caps, privacy, deployment, cost |
| [docs/data-dictionary.md](docs/data-dictionary.md) | Every table, setting, scanner rule and limit, and the seed runs with their planted risks |
| [docs/requirements-map.md](docs/requirements-map.md) | Every hackathon rule and judging criterion against what is built |
| [docs/look-and-feel.md](docs/look-and-feel.md) | How Overnight looks and moves, screen by screen; the clickable mockup is [docs/mockup/index.html](docs/mockup/index.html) |
| [docs/build-plan.md](docs/build-plan.md) | The order of work: decisions, phases with "Done when" tests, the budget, risks, the judge's walkthrough, the submission checklist, the spike log |
| [docs/netlify-setup.md](docs/netlify-setup.md) | The Netlify setup as it is, how to set it up again, lessons learned, follow-ups |
| [docs/seed-runs.md](docs/seed-runs.md) | The exact prompts for the ten seed runs and the recorded send-back on the sample shop in `sample-site/` |

## The code

| Where | What |
|---|---|
| `src/` | The pages: Vite, React and Material UI, themed from `src/tokens.ts` |
| `netlify/functions/` | `collect` (scheduled, daily), `collect-background` (the collection itself) and `sent` ("what we sent", read-only) |
| `netlify/lib/` | The Agent Runners module (the only caller of Netlify's API), the gateway module (the only caller of AI Gateway, through the providers' own SDKs), the collector, the diff's parse and redaction, the scanner's rules, the summary, the audit and the risk tiers, the Drizzle schema and the limits |
| `prompts/` | The prompts sent through AI Gateway (`summary.md`, `audit.md`), each with a version line; `npm run embed:prompts` copies them into the functions |
| `netlify/database/migrations/` | The migrations Netlify applies on deploy |
| `test/` | `npm test`: every test runs against fakes (of the Agent Runners API and of AI Gateway) and an in-memory Postgres, with no network, token or credit |

The commands are in `CLAUDE.md`, Commands.

## Pull requests

Every pull request follows `.github/pull_request_template.md` and states its risk tier from [REVIEW.md](REVIEW.md), which also tells the AI reviewer what to report as Important. Each production deploy costs 15 credits, so auto publishing is locked: a merge to `main` builds but is not published until Pim publishes it.

## Claude Code setup

This repo ships Netlify's Claude Code setup: `.claude/settings.json` enables Netlify's official plugin (`netlify-skills@netlify-context-and-tools`), `.mcp.json` adds Netlify's hosted MCP server and MUI's docs server (`mui-mcp`), `.claude/skills/ui-ux-pro-max/` adds a local UI/UX design search skill, and `CLAUDE.md` tells Claude which Netlify or UI tool to use for each job.

First run on each machine:

1. Install the Netlify CLI (`npm install -g netlify-cli`, Node 24, which this repo builds on) and run `netlify login` in your own terminal.
2. Open Claude Code in this repo. Accept the prompt to install the Netlify marketplace and plugin, and approve the `netlify` and `mui-mcp` project MCP servers if asked.
3. Run `/mcp`, pick `netlify`, and finish the browser sign-in. Run `/plugin` to confirm `netlify-skills` is enabled.
4. Link the folder: `netlify link` for an existing Netlify project, or `netlify init --skip-agent-setup` for a new one. Plain `netlify init` copies the skills into `.claude/skills/` again and duplicates the plugin.

## Claude Code Projects and other cloud sessions

Cloud sessions don't install plugins from this repo or sign in to `.mcp.json` servers, so they get Netlify through the claude.ai Netlify connector instead:

1. Connect Netlify once at https://claude.ai/customize/connectors.
2. Add this repo to the Claude project under its settings, then start a new thread so it clones the repo and loads `CLAUDE.md`.
3. The connector's `get-netlify-coding-context` tool serves the same content as the 16 Netlify skills; `CLAUDE.md` tells Claude how to use it.
