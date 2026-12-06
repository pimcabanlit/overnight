# Requirements map

Every Netlify Unwrapped rule and judging criterion that applies to Overnight, against what is built.
**Update a row when its status changes**, in the same PR as the change.

Source: the Netlify Unwrapped Official Rules (last updated Dec 1, 2026) and the hackathon facts page,
both in the project files, read on Dec 5, 2026. The rules are the authority; this is a working summary.
Where the rules and the landing page differ, the rules apply (Official Rules, preamble).

| Status | Meaning |
| --- | --- |
| **Not started** | Planned, no work yet |
| **In progress** | Work started, not yet shown working on a Deploy Preview |
| **Implemented** | Works on the live site (or, for submission items, done) |
| **Not planned** | Deliberately out of scope |
| **Blocked** | Waiting on something outside the work |

## Key dates

The rules use Pacific Time; Manila is 16 hours ahead.

| Milestone | Pacific | Manila |
| --- | --- | --- |
| Track 2 opens | Tue Dec 8, 12:00 AM | Tue Dec 8, 4:00 PM |
| **Track 2 closes (last production deploy that counts)** | **Mon Dec 14, 11:59 PM** | **Tue Dec 15, 3:59 PM**. Target: submit Mon Dec 14 by 10:00 PM Manila |
| Judging | Dec 15 to 17 | Dec 15 to 18 |
| Winners announced (finale livestream) | Fri Dec 18 | Dec 18 or 19, by the livestream's time |
| App must stay public, working and free until | Thu Dec 31 | Fri Jan 1, 2027 |

Work before Track 2 opens is allowed: the rule is that the app is created on or after Dec 1.

## What to build (rules, section 3)

| Requirement | Status | How Overnight meets it | Phase |
| --- | --- | --- | --- |
| New, created on or after Dec 1, 2026 | Implemented | Repo `pimcabanlit/overnight` and project `overnight-pim` created Dec 3; the commit history shows it | — |
| Fits the track's theme (Work tools or year in review) | In progress | Work tools: "something your team will open every morning", the morning review of what AI coding agents did overnight ([concept.md](concept.md)) | — |
| A featured primitive powers a core feature, not just appears in the code | Not started | Both featured primitives: **AI Gateway** writes every summary and audits every claim, across two providers, and drafts every send-back note; **Netlify Database** holds every run, flag, cached summary, decision and answer, and the trends are queries over it ([architecture.md](architecture.md)). Agent Runners is the data source only | 2 to 5 |
| Deployed on Netlify | In progress | `overnight-pim` builds from this repo (Deploy Previews since PR #1, Dec 5). Its production is still the static page of Dec 3, and production is published by hand (auto publishing locked, Dec 5) | 7 |
| Publicly accessible through Dec 31 | Not started | Team login protects every project on the team today; Pim makes `overnight-pim` and the sample site's previews public before launch (build plan, Phase 7, task 2) | 7 |
| Free to use, nothing for judges to pay for or install | Not started | No sign-in, no payment. The demo workspace is a morning of real runs that needs no agent run, no token and no Netlify account | 4 |
| Test credentials if a login is needed | Not planned | Judges never sign in. The live workspace is read-only for everyone; only Pim acts there | — |
| Follows Netlify's Terms of Use | In progress | Documented, public API operations only (never the internal hooks or upload endpoints); one Netlify account | — |
| On a credit-based plan | Implemented | The team is on Personal since Dec 5 (credit-based) | — |
| A credit pause doesn't disqualify; the last production deploy before the deadline is judged | — | Noted. Overnight caps its own spend (250-credit ceiling, a daily gateway budget) because the balance is shared with Unwrap | — |
| Starter kits and AI tools allowed; the app is substantially Pim's own work | Implemented | Pim picked the idea and directs and reviews the design and build; Claude Code writes code under review | — |
| No harmful, offensive, adult or misleading content | In progress | The demo data is fictional and says so; planted risks are labelled as planted; a replayed send-back says it is a recording; every signal comes from data (REVIEW.md rule 10) | 4 |
| Doesn't collect personal data without saying how it's used | Not started | The notice on home and in the "how it works" drawer: the visitor cookie, what is kept and until when, what is sent to which models, "what we sent" per run ([architecture.md](architecture.md), Privacy) | 4 |
| No one else's trademarks, characters, music or content without permission | In progress | The sample shop, its people and products are invented; the look, fonts (Open Font License) and drawings are Overnight's own ([look-and-feel.md](look-and-feel.md)); REVIEW.md rule 13 | 1, 5 |
| No malware, nothing unlawful | In progress | Diffs are shown as escaped text, never run; a content security policy on every page (`netlify.toml`, Phase 2: scripts from the site only, no framing); secrets in diffs are redacted before they are stored (Phase 2) | 2 |

## Who can enter (sections 2 and 5)

| Requirement | Status | Note |
| --- | --- | --- |
| 18 or older, eligible country, not a Netlify employee or judge's family | Implemented | Pim enters solo from the Philippines, which is not on the excluded list |
| One Netlify account per person | Implemented | Team `ephraim-cabanlit`, used for both weeks |
| One app per theme; each a separate, substantially different project | Implemented | Overnight is the Week 2 Work tools entry. Unwrap (Week 1, Gifting) is a separate project with no shared code, environment variables or Netlify project |

## Submission (section 4 and the facts page)

| Field | Status | Value or plan |
| --- | --- | --- |
| Live site URL | Not started | `https://overnight-pim.netlify.app`, public |
| Track and theme | Not started | Track 2, Work tools |
| Featured primitive, with a line on how it's used | Not started | AI Gateway and Netlify Database: "AI Gateway explains each agent run and has a second model from another provider audit the agent's own claim against its diff; Netlify Database keeps every run, flag, decision and answer, which the trends are built from. Agent Runners is the data source." |
| Netlify team slug | Not started | `ephraim-cabanlit` |
| Name and email; teammates | Not started | Pim, solo |
| App name and one-line description | Not started | Overnight: "The morning review for AI coding agents: what they did overnight, ranked by risk, with every claim checked against the diff." |
| Code link (optional) | Not started | This repo, or shared within 5 business days if Netlify asks |
| Entry in English | In progress | App, docs and submission in English |
| Submitted at netlify.com/unwrapped/submit | Not started | Build plan, Phase 7, task 4 |

## Deadlines and changes (section 6)

| Rule | Status | How Overnight follows it |
| --- | --- | --- |
| Judged as of the last production deploy before the deadline | Not started | The final production deploy lands on Mon Dec 14 (Manila), with Pim's go-ahead, then one collection runs on it |
| No production deploys after the deadline until winners are announced | Not started | None from Tue Dec 15, 3:59 PM Manila until Dec 18. Scheduled collections and send-backs write data, not deploys, so the app keeps working; caps and settings are fixed before the deadline |

## Judging (section 7)

**Stage one (pass or fail):** fits the theme, meaningfully uses a featured primitive, follows the rules.

| Criterion | Status | How Overnight passes it |
| --- | --- | --- |
| Fits the theme | In progress | A work tool a team opens every morning |
| Meaningfully uses a featured primitive | Not started | No gateway, no summary, audit or note; no Database, no morning, decisions or trends. The "how it works" drawer names the primitive behind each screen |
| Follows the rules | In progress | The rows above |

**Stage two (equally weighted; ties broken by creativity, then use of the primitive, then polish):**

| Criterion | What the rules ask | Status | How Overnight answers it |
| --- | --- | --- | --- |
| Creativity | How original and delightful the idea and its execution are, and how well it fits the theme | Not started | A second model auditing the first model's summary and the agent's own claim, sentence by sentence, with struck-through claims that land on their lines. A review loop that converges. A morning that brightens from graphite to indigo as runs are cleared ([look-and-feel.md](look-and-feel.md)) |
| Use of the Netlify primitive | How meaningfully and effectively the app uses the featured primitive | Not started | AI Gateway across two providers through their own SDKs, schema-checked output, caching by diff hash, a daily credit budget and a "what we sent" log of every call. Netlify Database with migrations, an audit trail, per-visitor rows, atomic caps and trends as queries; kept asleep by the CDN cache |
| Polish | Design, usability, and how reliably it works | Not started | One style set in [look-and-feel.md](look-and-feel.md) with a clickable mockup (Dec 5); every state (quiet night, waiting, failed run, expired token, not fully read, audit unavailable, budget spent) designed; checked at 375px and 1280px with reduced motion; the demo works with the Agent Runners API down |

## Prizes

Grand prizes ($3,000, $1,500, $1,000) are picked from both tracks, then each track's top three. Each
person can win only one prize.

## Beyond the brief

Things the judges did not ask for, built because they make a review tool safe to trust:

| Item | Status | Where |
| --- | --- | --- |
| Flags from deterministic rules only; models explain and audit, never flag or clear | In progress: the 13 rules are built (Phase 2); the summary (Phase 3, task 1) only explains, and nothing it returns touches a flag | [architecture.md](architecture.md), The scanner |
| Two providers: the auditor is never the writer's provider | Implemented (Phase 3, task 1): `OVERNIGHT_MODELS` is refused when the writer and auditor share a provider, which turns the gateway off | [architecture.md](architecture.md), The AI Gateway calls |
| Untrusted text quoted, delimited and capped for models, escaped for the page; team rules read from production, never the run's diff | Not started | [architecture.md](architecture.md), The scanner |
| Secrets in diffs redacted before they are stored or sent | Implemented (Phase 2): diffs, prompts and claims are redacted before they are stored, hashed or scanned | [data-dictionary.md](data-dictionary.md), Scanner rules |
| Honest coverage: "not fully read", "audit unavailable", "what we sent" | Implemented (Phase 3): "not fully read" and "audit unavailable" put a run in look closely; every gateway call is a row with exactly what it sent; each run keeps a review stamp; `/runs/:id/sent` shows them with what the checks can't see, and the run page (Phase 4, task 1) shows the stamp beside its flags | [architecture.md](architecture.md), Tiers |
| A daily gateway budget, caps per visitor, rate limits, send-backs off by default | In progress: the daily budget is built (Phase 3, task 1: no call without `GATEWAY_CREDITS_PER_DAY`, each call's most possible cost reserved first); the per-visitor note cap, the rate limits on `act` and `ai`, and send-backs off by default with a daily cap are built (Phase 4, task 3); the rest waits for Phase 5 | [architecture.md](architecture.md), Caps and the cost guard |
| The morning briefing (Pim's Dec 6 ask) | In progress (Phase 6, task 5): `/briefing` is built, with the count by tier, the top item, notable changes and a bigger picture written once per morning through AI Gateway inside the daily budget, or counted from the rules; and the email to Pim through Resend is built against a fake (one message to the configured address, none when off), waiting for Pim's account and key | [architecture.md](architecture.md), The morning briefing |
| An MCP endpoint: agents read their review history and the team's rules before they start | Implemented (Phase 6, task 3): `POST /mcp` with four read-only tools (the morning, one run's review, the team's rules, the review history), tested with the official SDK's client; public like the pages, no secret, no spend, and every answer marks the agents' text as data | [architecture.md](architecture.md), The MCP endpoint |
| "Try your own diff": a judge reviews a diff of their own | Implemented against the fakes (Phase 6, task 2): `/try` runs the rules, the summary, the audit and the tier on a pasted diff, capped at 16 KB and 20 files, rate limited, 3 tries with AI a visitor and 50 a day inside the daily budget; past a cap the rules still run and the page says why. Secrets are redacted and the diff is quoted before any model sees it | [architecture.md](architecture.md), Try your own diff |
| A self-check that scores the reviewer against the planted risks | Implemented against the fakes (Phase 6, task 1): the ten seed runs (stand-ins until the real ones exist) are scored on the current models and prompts, once per combination, inside the daily budget and its own cap; `/self-check` shows each score with its date, models and prompt versions, and says when one is worse than the one before. Off until Pim sets `SELFCHECK_ON` | [architecture.md](architecture.md), The self-check |

## Gaps to close

In order of risk to the submission:

1. **Unwrap first.** Phase 2 (collect and scan) is built against fakes (Dec 5); Phases 3 to 5 follow
   once Unwrap ships on Mon Dec 7.
2. **The seed runs.** The demo needs ten real runs and a recorded send-back on the sample site, each with
   Pim's go-ahead, while Unwrap may need the same three run slots.
3. **Public access.** Team login protects every project today. Production and the sample site's
   previews must open logged out before launch, and the collector's handover needs it too (spike 5).
4. **Database cost on judges' visits.** Spike 3 showed the CDN serves a cached function response
   without running it again, and purge by tag refreshes it; spike 2's credits per wake are still to read.
