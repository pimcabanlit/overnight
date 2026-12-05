# Netlify setup

The log of Overnight's Netlify setup: what exists, how to set it up again, what was checked, what went
wrong and how it was fixed, and what is still to do. **No secrets here:** tokens are named, never shown,
and real values live only in Netlify environment variables marked secret, or in Pim's own shell.

Terms used throughout:

- **A team** owns projects, members and the credit balance. Overnight's is `ephraim-cabanlit`, shared
  with Unwrap (Pim's Week 1 entry).
- **A project** (also called a site) is one deployable website with its own URL, settings, environment
  variables and database.
- **A deploy** is one snapshot of a project. The **production** deploy is what the main URL serves; a
  **Deploy Preview** is a deploy for a pull request or an agent run, at its own URL, with its own
  database branch.
- **Credits** pay for AI Gateway calls, agent runs, production deploys and the database's compute. One
  balance serves every project on the team.

## Current state (Dec 5)

| Item | Value |
| --- | --- |
| Team | `ephraim-cabanlit`. Pim is the only member and the Owner. Plan: **Personal** since Dec 5 (1,000 credits a month, 3 active agent runs, auto recharge off). **Every production deploy costs 15 credits**; Deploy Previews are free |
| Project | `overnight-pim`, https://overnight-pim.netlify.app, admin at https://app.netlify.com/projects/overnight-pim, site ID `bf2aef88-5eda-491e-b26c-c5f89eebdf4b`. Linked to `pimcabanlit/overnight` (private); production branch `main`, **auto publishing locked** since Dec 5 (Pim, to stop paying 15 credits for every merge; the published deploy is `main@a05f10d`, PR 3), a Deploy Preview for every pull request against `main`, branch deploys off |
| Build settings | Set in the UI: base `/`, no build command, no publish directory, functions directory `netlify/functions`, Node.js 24, build image Ubuntu Noble 24.04. `netlify.toml` holds only the `$schema` line until the framework is chosen; its settings will override the UI's |
| Production deploy | `6b10efb08da5a9826bb7a62e` from `main@56e2d54`, Dec 3, 12:27 PM Manila (10 seconds). The next three pushes to `main` (`fcfe3a6`, `a4bc313`, `307c489`, Dec 3) failed with "Build blocked: Unrecognized Git contributor" (lesson 1) |
| Regions | Functions `iad`, Blobs `us-east-2` (from the production deploy) |
| AI Gateway | Turns on after the first production deploy, which exists. Not yet called |
| Netlify Database | Not provisioned yet: it is created on the first deploy that has `@netlify/database` in `package.json` |
| Access control | **Team login on all of the team's projects**, production included. Nothing is public yet |
| Collaboration tools | Netlify Drawer enabled on Deploy Previews; heads-up display off |
| Automatic deploy deletion | 90 days (can't be changed on this plan) |
| Git contributors | Pim's GitHub account `pimcabanlit` is linked under Team settings > Members > Git contributors (Dec 3), so commits authored as Pim build |
| Environment variables | None set for Overnight |
| AI Credit Usage Limit | Team-wide, **500 credits**, set Dec 5 for Unwrap. It stops Agent Runner runs only; it **does not cap AI Gateway** |
| Claude Code toolkit | `.claude/settings.json` enables `netlify-skills@netlify-context-and-tools`; `.mcp.json` adds `https://mcp.netlify.com/mcp`. Cloud sessions use the claude.ai Netlify connector instead (README) |

## Network access (cloud sessions)

Checked Dec 5 from a Claude Code cloud session:

- Reachable: `docs.netlify.com` (the docs as Markdown: append `.md` to a page's URL) and
  `raw.githubusercontent.com` (Netlify's OpenAPI spec, `netlify/open-api`, `swagger.yml`).
- Blocked: `open-api.netlify.com` (the `netlify.toml` schema), `www.netlify.com` and `*.netlify.app`.
  Read them in Pim's Chrome (`CLAUDE.md`, Working with Pim).
- `mcp.netlify.com` is reached by the claude.ai connector, not by the session. Claude's own work never
  calls `api.netlify.com`; only the app's functions do, at runtime.
- The Netlify CLI is not installed in cloud sessions; install it with `npm install -g netlify-cli` when a
  task needs it, and sign it in only on Pim's own machine.

## Set it up again

1. **Team.** A team on a credit-based plan (the rules require one; Free qualifies). Only Pim changes the
   plan.
2. **CLI.** Node 24, then `npm install -g netlify-cli`, then `netlify login` in Pim's own terminal. Check
   with `netlify status`. Never pass a token on the command line (`--auth`).
3. **Claude Code.** Locally: open Claude Code in the repo, accept the Netlify marketplace and plugin,
   approve the `netlify` MCP server, then `/mcp` and sign in. In the cloud: connect Netlify once at
   https://claude.ai/customize/connectors and start a new thread. Details in the README.
4. **Project.** Create `overnight-pim` on the team and connect it to `pimcabanlit/overnight` through the
   Netlify GitHub App. Link Pim's GitHub account under Git contributors. Locally, `netlify link`.
5. **Database.** Add `@netlify/database` (and `drizzle-orm@beta`, `drizzle-kit@beta`), commit the first
   migration in `netlify/database/migrations`, and open a PR: the Deploy Preview provisions a branch and
   applies the migrations.
6. **Before launch.** Make production public (the `netlify-access-control` skill), add rate-limiting
   rules for the functions that call AI Gateway, and make the final production deploy, with Pim's
   go-ahead, before Tue Dec 15, 3:59 PM Manila. Then none until Dec 18.

## Verified

| Date | What | How |
| --- | --- | --- |
| Dec 5 | Project, repository link, build settings, deploy history, Drawer, deploy deletion | Netlify MCP project and deploy readers; Deploys and Developer settings pages in Pim's Chrome |
| Dec 5 | Commits authored as Pim build: PR 1's Deploy Preview completed in 10 seconds | Deploys page in Pim's Chrome |
| Dec 5 | Network access from a cloud session | `curl` status codes from the session |
| Dec 5 | AI Gateway env vars, limits, rate limits per plan (Personal: 450 credits a minute per team); Database provisioning, branches and migrations | `get-netlify-coding-context` for `netlify-ai-gateway` and `netlify-database` |

## Lessons learned

Carried over from Unwrap's setup where they apply to this team, then Overnight's own.

| # | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| 1 | Production deploys of `fcfe3a6`, `a4bc313` and `307c489` failed (Dec 3): "Build blocked: Unrecognized Git contributor" | On this plan Netlify builds private-repo commits only from verified team members | Commits are authored as Pim with the Claude co-author trailer, and `pimcabanlit` is linked under Git contributors (Dec 3). The next pull request's Deploy Preview confirms the fix |
| 2 | Unwrap's Free allowance ran out on Dec 5 and Netlify paused production deploys and Agent Runners | Every production deploy costs 15 credits, so merges added up | Say what a merge costs before asking Pim to merge; batch small PRs; check work on free Deploy Previews |
| 3 | `/security-review` fails in a cloud session: no `origin/HEAD` | A fresh cloud clone has no remote default branch ref | `git remote set-head origin main`, then run it again |
| 4 | Tests failed on a Windows clone (Unwrap) | `core.autocrlf=true` checked files out with CRLF | `.gitattributes` asks for LF on every machine |
| 5 | The docs page's skill table names `netlify-db` and `netlify-cli-and-deploy` | Out of date (Dec 2026) | The real skill names are `netlify-database` and `netlify-deploy` |
| 6 | `vite build` failed in Unwrap with "Cannot read properties of undefined (reading 'Intrinsic')" | TypeScript 7 has no JavaScript API, which the Netlify Vite plugin's tooling loads | Pin TypeScript 6 until the plugin supports 7, if this repo uses Vite |
| 7 | An environment variable didn't reach production functions (Unwrap) | A function sees a variable only from deploys built after it is set | Set a variable before the deploy that needs it |
| 8 | A token pasted into a variable's Key box showed in the list (Unwrap) | Netlify hides values, never keys | When guiding Pim: the name goes in Key, the secret only in the value box. If a secret shows, delete and revoke it at once |

## Observed cost

Filled in from the first gateway calls, seed runs and deploys.

| Date | What | Models or agent | Credits | Notes |
| --- | --- | --- | --- | --- |

## Follow-ups

1. **Make `overnight-pim` public** before launch, keeping private routes behind the app's own sign-in.
2. **Rate-limiting rules** on every function that calls AI Gateway, once they exist.
3. **Measure** the summary and audit on two or three model pairs before setting caps.
