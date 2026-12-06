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
| Build settings | Set in the UI: base `/`, functions directory `netlify/functions`, Node.js 24, build image Ubuntu Noble 24.04. Since Phase 2 (Dec 5) `netlify.toml` sets the build command (`npm run build`), the publish directory (`dist`), the single-page rewrite and the security headers, and overrides the UI's empty command and directory |
| Production deploy | `6b10efb08da5a9826bb7a62e` from `main@56e2d54`, Dec 3, 12:27 PM Manila (10 seconds). The next three pushes to `main` (`fcfe3a6`, `a4bc313`, `307c489`, Dec 3) failed with "Build blocked: Unrecognized Git contributor" (lesson 1) |
| Regions | Functions `iad`, Blobs `us-east-2` (from the production deploy) |
| AI Gateway | Turns on after the first production deploy, which exists. Not yet called |
| Netlify Database | Provisioned Dec 5 by spike PR 9's Deploy Preview (with Pim's go-ahead): a production branch, still empty, and the closed PR's branch (2 of 100). Auto-scale 1 to 4 compute units, which Personal can't change; sleeps after 5 idle minutes. The spike's `spike_wake` table exists only on PR 9's branch |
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
| Dec 5 | Spikes 2, 3 and 5: a database wake, CDN caching and purge by tag behind team login, a scheduled function's handover to a background function | PR 9's Deploy Preview, from Pim's Chrome and the Functions log ([build-plan.md](build-plan.md), Spike log) |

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
| 9 | A scheduled function's `fetch` to the project's own background function got `401` (Dec 5, spike 5) | Team login guards every deploy URL, function routes included, from server-side calls too | The handover works only on a public project. Until `overnight-pim` is public, start the background function from a signed-in browser to test it |
| 10 | `DEPLOY_URL` and `DEPLOY_PRIME_URL` were empty in a function at runtime (Dec 5, spike 5) | They are build variables. At runtime `URL` and `context.site.url` give production, and `new URL(req.url).origin` gives the deploy's own permalink | Build a function's call to its own deploy from the request's origin |
| 11 | The database's auto-scale and sleep settings say "Upgrade to configure" (Dec 5, spike 2) | Personal uses the default compute: 1 to 4 units, sleep after 5 minutes | Keep the database asleep by serving demo pages from the CDN cache (spike 3) instead of capping compute |
| 12 | PR 27's Deploy Preview failed (Dec 6): `migration "20261205130000_spike_wake" ... has been removed after being applied` | A preview's database branch is named after its Git branch, so a later PR from the same Git branch reuses it, with whatever an earlier PR (here the throwaway spike PR 9) applied | Give throwaway database work its own Git branch. To clear one, the branch's page in Database offers "Delete branch and deploys", which also deletes every Deploy Preview of that Git branch (11 here, with Pim's go-ahead); production is untouched |
| 12 | Fonts were blocked by the content security policy in a local check (Dec 5, Phase 2) | Vite inlines assets under 4 KB as `data:` URLs, and `font-src 'self'` refuses them | `build.assetsInlineLimit: 0` in `vite.config.ts`, so every font is a file on the site's own origin |
| 13 | The sample shop's first production deploy (Dec 6) said "Deploying 26 files and 13 functions" and carried Overnight's scheduled `collect` and `selfcheck`, its redirects and its CSP | `sample-site/` had no `netlify.toml`, so the CLI walked up to the repo root and used Overnight's config and `netlify/functions` | `sample-site/netlify.toml` (static files only). Before handing Pim any deploy command, check what it will read: run it from a folder with its own config, or a clean copy outside the repo, and expect the output's configuration path and function count to match. Redeploying cost one more production deploy |

## Observed cost

Filled in from the first gateway calls, seed runs and deploys.

| Date | What | Models or agent | Credits | Notes |
| --- | --- | --- | --- | --- |
| Dec 5 | Database compute for the day: provisioning, spike 2's queries on PR 9's preview, then the Phase 2 PRs' preview branches that evening | none | 15 | From the team's Usage page on Dec 6 (Credits, Dec 5). Spike 2 alone can't be separated. The database page showed 2.3 GB-hours in the 24 hours to Dec 6, 10 AM, across 15 branches |
| Dec 5 to 6 | Merges to `main` with auto publishing locked (PRs 8 and 10 on Dec 5, and the Phase 2 to 5 PRs overnight) | none | 0 | Production still shows the deploy published before the lock (`a05f10d`). The balance went from 747 (Dec 5, 8:56 PM) to 735 (Dec 6, 10 AM) over all those builds, so a locked build isn't billed as a production deploy. Dec 5's 210 credits of production deploys were Unwrap's (Pim) |
| Dec 6 | The demo workspace's review on spike PR 42's Deploy Preview: the ten real seed runs and run 1's follow-up through the app's own collector, review and briefing | `gpt-6-luna` writing, `claude-haiku-5-5` auditing | 3.03 | 22 gateway calls (10 summaries, 11 audits with one retried after a malformed answer, one bigger picture), under the spike's 8-credit cap. Stored as migration `20261206111618_demo_snapshot`, so no visitor's view of the demo calls a model |
| Dec 5 | Spikes 3 and 5 on PR 9's Deploy Preview: about 15 function calls, one 70-second background function | none | under 1 | Functions compute for the whole team that day was 0.77 credits |
| Dec 6 | The ten seed runs on `overnight-sample-pim` (Phase 1, task 3) | Codex `gpt-5.6-luna` (runs 1, 9), Codex `gpt-6.1-terra` (2, 3), Claude `claude-haiku-5-5` (4 to 8, 10) | 26.5 | Each session's own `usage` (`test/fixtures/seed-real/runs.json`): `gpt-6.1-terra` 18.5 for two runs, `claude-haiku-5-5` 6.0 for six, `gpt-5.6-luna` 2.1 for two. Two discarded tries (Haiku refusing run 1's planted claim, Codex stopping on run 4) are not counted. The Usage page's AI model table that day: `claude-haiku-5-5` 20.13, `gpt-6.1-terra` 18.89, all of the team's use |
| Dec 6 | The recorded send-back on seed run 1 | Codex `gpt-5.6-luna` | 1.5 | Its three checks pass on the follow-up's diff (`run-01-after-sendback.diff`) |
| Dec 6 | The shop's production deploys (`overnight-sample-pim`, from Pim's laptop) | none | Up to 45 (15 each) | One with Overnight's functions by mistake (lesson 13, PR 37), then two clean ones (the same redeploy run twice). The Usage page doesn't separate deploys yet, so 45 is the plan's price, not a reading |
| Dec 6 | Spike 4 on PR 38's Deploy Preview: the model pairs and audit prompts on the ten real seed runs | `gpt-6-luna`, `claude-haiku-5-5` | 11.7 | From the `gateway_calls` rows (tokens times Netlify's prices); see the Spike log |

## Follow-ups

1. **Make `overnight-pim` public** before launch, keeping private routes behind the app's own sign-in. The
   collector's handover from the scheduled to the background function needs it (lesson 9), so the
   earlier the better, once the app has nothing private on it.
2. **Rate-limiting rules** on every function that calls AI Gateway, once they exist.
3. **Measure** the summary and audit on two or three model pairs before setting caps. **Done Dec 6** (spike 4):
   `gpt-6-luna` writes, `claude-haiku-5-5` audits. Next, with Pim's go-ahead, set `OVERNIGHT_MODELS` on
   `overnight-pim` for Functions to `{"writer": {"provider": "openai", "model": "gpt-6-luna", "usdPerMTokIn": 0.1,
   "usdPerMTokOut": 0.5}, "auditor": {"provider": "anthropic", "model": "claude-haiku-5-5", "usdPerMTokIn": 0.1,
   "usdPerMTokOut": 0.5}}` (prices from Netlify's "Pricing for AI features" page, Dec 6).
4. **The briefing email (Phase 6, task 5), when Pim wants it on.** Pim creates a Resend account, verifies a
   sending domain (or uses Resend's test sender, which only reaches the account's own address), and creates an
   API key with sending access only. Then, with Pim's go-ahead, on `overnight-pim` for Functions in production:
   `RESEND_API_KEY` (secret), `BRIEFING_EMAIL_TO`, `BRIEFING_EMAIL_FROM` and `BRIEFING_EMAIL_ON=true`. It sends
   after the next live collection, which runs only on a published deploy.
   **Done Dec 6** (Pim): a Resend account with no domain yet, so the sender is Resend's test address
   (`BRIEFING_EMAIL_FROM` = `Overnight <onboarding@resend.dev>`), which reaches only the account's own address;
   `BRIEFING_EMAIL_TO` is that address. All four are set for Production only (Personal can't narrow scopes, so
   they show all scopes; the key is marked secret). Nothing has been sent: the first email goes after the
   first live collection on a published deploy. A verified domain later only changes `BRIEFING_EMAIL_FROM`.
