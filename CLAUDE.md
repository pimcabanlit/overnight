# Overnight

Netlify Unwrapped hackathon, Week 2 (work tools). Due December 15, 2026 (check the exact cut-off time on the hackathon page). This is its own Netlify project and its own repo; do not share code, env vars or a Netlify project with Unwrap.

Netlify project: `overnight-pim` (https://overnight-pim.netlify.app, admin at https://app.netlify.com/projects/overnight-pim), on Pim's personal team. It deploys from `main` and builds Deploy Previews for pull requests. Use `--project overnight-pim` with `netlify agents:*` when the folder is not linked.

## What powers the core feature

Overnight is a morning review of what AI coding agents did overnight. The AI Gateway reads and summarizes the work, and Netlify Database keeps the record of runs, summaries and the decisions made on them.

| Part of the app | Netlify primitive | Skill |
|---|---|---|
| Summaries, risk flags and triage of each agent's work | AI Gateway, through the official Anthropic, OpenAI or Gemini SDK with no API key in code | `netlify-ai-gateway` |
| Runs, diffs, summaries, review decisions, history | Netlify Database (Postgres), with Drizzle and migrations in `netlify/database/migrations` | `netlify-database` |
| Collecting the night's activity before the morning | Scheduled Functions, plus Background Functions for long jobs | `netlify-functions` |
| Streaming a summary into the page, or long-lived connections | Functions streaming, or Netlify Server (Early Access) if a long-lived process is needed | `netlify-functions`, `netlify-server` |
| Keeping the internal tool private | Team login protection or Identity | `netlify-access-control`, `netlify-identity` |

Where the overnight activity comes from (GitHub pull requests, Netlify Agent Runner tasks, or both) is still open. Settle it before writing the collector, and check the public API reference (https://open-api.netlify.com/) before app code reads Agent Runner tasks, since the skill warns that undocumented endpoint shapes are not a public contract.

Primitive rules for this repo:

- The AI Gateway only turns on after the project's first production deploy, so ship a production deploy early (with Pim's go-ahead).
- Do not set `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` or their `*_BASE_URL` on the Netlify project: Netlify never overrides your own keys, so setting one turns the gateway off for that provider. Use `NETLIFY_AI_GATEWAY_KEY` and `NETLIFY_AI_GATEWAY_URL` when you need to be explicit.
- The gateway limits input to 200k tokens and supports only the default 5-minute prompt cache for Claude, with no batch API. Trim diffs before sending them.
- Add rate limiting rules for any function that calls the gateway, so one visitor cannot burn the team's credits.
- Every Deploy Preview and agent run gets its own database branch copied from production. Write schema changes as migrations; never edit production data by hand. Install `drizzle-orm@beta` and `drizzle-kit@beta` as the docs recommend, and point Drizzle's `out` at `netlify/database/migrations`.

## Netlify AI development toolkit (use it, don't work from memory)

Where Netlify's tools come from depends on where Claude Code runs:

- **Cloud sessions** (Claude Code Projects threads, Claude Code on the web): Pim's claude.ai **Netlify connector** provides the Netlify MCP tools, prefixed `mcp__Netlify__`. Cloud sessions do not install plugins from this repo or sign in to servers in `.mcp.json`. The 16 Netlify skills are not installed there, so get each skill's content from the connector's `get-netlify-coding-context` tool: pass the skill name below as `creationType` (for example `netlify-functions`), and a file such as `references/migrations.md` as `reference` for deeper detail.
- **Local Claude Code** (terminal on Pim's computer): `.claude/settings.json` enables Netlify's official plugin (`netlify-skills@netlify-context-and-tools`), which installs the 16 skills, and the root `.mcp.json` adds Netlify's hosted MCP server as `netlify` (tools prefixed `mcp__netlify__`).

Either way the content is the same. Use it throughout development:

| Need | Use |
|---|---|
| Any Netlify platform fact: APIs, config keys, limits, CLI flags, pricing behaviour | The matching skill below first (in cloud sessions, `get-netlify-coding-context` with that skill name). Fall back to the docs as Markdown (append `.md` to any docs.netlify.com URL; index at https://docs.netlify.com/llms.txt) only if the skill lacks coverage |
| API endpoints, server-side logic, background, scheduled or streaming work | `netlify-functions` skill |
| Middleware, geolocation, request rewriting at the edge | `netlify-edge-functions` skill |
| Long-lived Node server, WebSockets, SSE, work that outlives a request | `netlify-server` skill (Netlify Server is Early Access) |
| Any dynamic or relational data | `netlify-database` skill, plus `netlify database` CLI commands |
| Files, images, user uploads | `netlify-blobs` skill, `netlify-image-cdn` skill (`references/user-uploads.md` for the full pipeline) |
| Calling AI models from app code | `netlify-ai-gateway` skill |
| `netlify.toml`, redirects, headers, deploy contexts, environment variables | `netlify-config` skill, and validate against https://open-api.netlify.com/netlify.schema.json |
| Framework adapter, `netlify dev`, the Netlify Vite plugin | `netlify-frameworks` skill |
| CDN cache headers, cache tags, purge | `netlify-caching` skill |
| HTML forms and submissions | `netlify-forms` skill |
| Sign-ups, logins, roles for app users | `netlify-identity` skill |
| Who can reach the site or previews (password, team login, SSO) | `netlify-access-control` skill |
| CLI install and auth, linking, deploys, failed deploys | `netlify-deploy` skill, then the MCP server's deploy and observability reader tools, or `netlify logs` |
| Running Netlify Agent Runner tasks (`netlify agents:*`, `netlify create`) | `netlify-agent-runner` skill |
| Exposing this app to AI agents as an MCP server | `netlify-mcp-servers` skill |
| Live account state: projects, deploys, env vars, extensions, forms, request logs | Netlify MCP reader tools (`*-services-reader`, `netlify-open-deployments`). Changes go through the `*-services-updater` tools, which always ask first |
| Writing Netlify code when the skills are not loaded | `get-netlify-coding-context`, which serves the same skill content |
| Turning a Claude Design into a Netlify site | The connector's `import-claude-design-from-url` and `get-design-import-job-status` tools (cloud only) |

Locally, plugin skills are namespaced, so invoke one by name as `/netlify-skills:netlify-functions` (and so on) when it does not load on its own.

Rules:

- Check the current skill or doc for any Netlify API, `netlify.toml` key, environment variable or CLI flag before writing it. Run `netlify <command> --help` before using a flag you have not used in this repo. Keep `"$schema" = "https://open-api.netlify.com/netlify.schema.json"` at the top of `netlify.toml` and check every change to the file against it.
- If neither the skills nor the Netlify MCP tools are available in a session, say so before writing Netlify code instead of guessing. In a cloud session that means the claude.ai Netlify connector is off: Pim reconnects it at https://claude.ai/customize/connectors and starts a new thread. Locally, reinstall with `/plugin install netlify-skills@netlify-context-and-tools` and check with `/mcp` and `/plugin`.
- Use only documented Netlify CLI surfaces: no `curl` to `api.netlify.com`, no raw `psql` against Netlify Database (use `netlify database connect --query "..."`), and `netlify api` only when Pim asks. When a documented command or deploy fails, report the exact error, the deploy log URL and the branch, then stop. Do not invent a workaround.
- The Netlify CLI signs in with `netlify login` (opens a browser) or a `NETLIFY_AUTH_TOKEN` environment variable set in Pim's shell or in CI. Check with `netlify status`. Never ask for, print, or pass a token on the command line (no `--auth`), never read the CLI's `config.json`, and never print secret env values (`env:list --plain/--json`, `database status --show-credentials`). `.claude/settings.json` denies these.
- The Netlify MCP server signs in per person with OAuth on first use, so `.mcp.json` holds only its URL and no secret. Claude Code asks once per machine to approve project MCP servers; approve `netlify`, then run `/mcp` and authenticate. If OAuth keeps failing, add a personal access token only in your local config with `claude mcp add` (local scope), never in this repo.
- Link this folder with `netlify link`, or `netlify init --skip-agent-setup` for a new project. Plain `netlify init` also copies the skills into `.claude/skills/` and adds the MCP server again, which duplicates what the plugin already provides.
- Draft deploys (`netlify deploy`) are fine for checks. Production deploys (`netlify deploy --prod`), env var changes, database resets or migrations, and anything that starts an Agent Runner run (`netlify create`, `netlify agents:create`) cost credits or change live state, so they need Pim's go-ahead.
- Known quirks (December 2026): the docs page's skill table still says `netlify-db` and `netlify-cli-and-deploy`; the real skill names are `netlify-database` and `netlify-deploy`. The `netlify-agent-runner` skill lists `claude`, `codex`, `gemini` as agents, but CLI 27.22 accepts `claude`, `codex`, `antigravity`; trust `--help`. The old MCP URL `netlify-mcp.netlify.app` still works but new setups use `https://mcp.netlify.com/mcp`.
- Inside a Netlify Agent Runner, Netlify applies its skills automatically and the agent works on a new branch with its own Deploy Preview and database branch. The plugin and MCP setup here only matter for local Claude Code.
- Netlify needs Node 22.13 or later for the CLI; Netlify recommends Node 24 for agent setup. Keep `.netlify/` and `.env*` out of git.
