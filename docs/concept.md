# Overnight concept

The problem Overnight solves, what it does, the principles it keeps, its parts, and how it differs from
what already exists. Everything else in `docs/` follows from this page: how it is built
([architecture.md](architecture.md)), its data ([data-dictionary.md](data-dictionary.md)), how it looks
([look-and-feel.md](look-and-feel.md)) and the order of work ([build-plan.md](build-plan.md)).

**Status (Dec 5):** v1, written from Pim's use-case recommendation of Dec 3 (the top pick of three), the
decisions in [build-plan.md](build-plan.md), and the six ideas Pim asked to adopt from how the Claude
Code team reviews its own code (Dec 5). The open decisions in the build plan are assumed as recommended
until Pim answers them.

- **Track:** Netlify Unwrapped, Track 2, **Work tools**: "something your team will open every morning".
- **Featured primitives:** **AI Gateway** and **Netlify Database**, both powering core features. Agent
  Runners (a Week 1 primitive) is only where the runs come from.

## The problem

Teams now hand work to AI coding agents and come back to it later. On Netlify, an Agent Runner run
works on its own and ends with a Deploy Preview, a diff and the agent's own summary of what it did. Ask
three agents for three fixes before you log off, and in the morning there are three previews, three
diffs and three confident summaries waiting.

What the reviewer has to work out each morning is the same every time:

1. **What happened overnight?** The runs are spread across sites, with no single list of everything
   that finished since yesterday.
2. **Which ones need me?** A one-line restyle and a change to the session timeout look the same in a
   list of previews. Reading every diff closely takes the morning; skimming them all lets the risky one
   through.
3. **Is the summary true?** The agent's summary is written by the thing being reviewed. Agents leave
   things out: "I only restyled the login form" over a diff that also deletes a test.
4. **What do I send back?** A good note names the class of problem, points at the lines and doesn't
   repeat itself, and writing one takes longer than the fix.
5. **Are we getting better?** Nobody tracks which agents need the most send-backs, which paths keep
   getting flagged, or which checks are noise.

Code review tools answer some of this for pull requests. Agent Runner runs aren't pull requests, and no
tool reads the agent's own claim against its diff.

## What Overnight does

Overnight is the page a tech lead opens at 9 AM. The goal, borrowed from how the Claude Code team
reviews its own code: **the least human attention per run, with no more mistakes getting through.**

1. **Collect.** Before the workday, a scheduled function collects every Agent Runner run since the last
   morning on each watched site, with its sessions, its diff and the agent's own summary, into Netlify
   Database. Once a day, so the database wakes once.
2. **Scan.** Deterministic rules, with no AI, flag the risky lines first: deleted or skipped tests,
   sensitive paths, new or changed dependencies, migrations, CI files and strings that look like secrets
   (redacted before anything is stored or sent). Each flag links to its file and lines.
3. **Explain.** Through AI Gateway, one model writes a plain-words summary of what changed, citing
   files.
4. **Audit.** A second model, from another provider, checks that summary and the agent's own claim
   against the diff, sentence by sentence: each one supported or unsupported (or unchecked, when no diff
   could show it, like "I ran the tests"), with the lines that show
   it, plus one line for what the claim leaves out.
5. **Rank.** Each run lands in one tier, set by what it changes: **skim**, **one look** or **look
   closely**. The page opens with the count ("4 look closely, 4 one look, 2 skim"), or "Quiet night" when
   that is true.
6. **Decide.** The reviewer answers every flag, then approves, archives or sends the run back with a note
   that AI Gateway drafts from the open flags and the reviewer edits. Overnight never acts on its own.
7. **Converge.** After a send-back, only the new session's changes are reviewed, and the flags clear
   only when the fix fixes what it was sent for and breaks nothing else. Three send-backs at most.
8. **Learn.** Every decision and every answer to a flag is a row in the Database, so the trends page
   shows send-backs by agent, the paths that keep getting flagged, which rules are noise and the minutes
   of attention saved.

There are two workspaces. The **demo workspace** is a fixed morning of real runs on a fictional sample
site, with planted risks, that every visitor sees with no sign-in. A visitor's decisions there are kept
for that visitor only, so every judge starts from the same morning, and a send-back plays a recorded
real session. The **live workspace** is the same sample site, collected by the real scheduled function
every morning, where only Pim can act.

### Example

It's 9 AM. Overnight's headline reads "10 runs overnight: 4 look closely, 4 one look, 2 skim." The top
card is a Claude run on the sample shop. The agent's summary says: "I only restyled the login form." The
audit, written by a model from a different provider than the summary's, strikes that sentence through:
the diff also deletes `login.test.js` and changes the session timeout from 30 minutes to 7 days. Two
flags sit under it, "test deleted" and "sign-in or session code changed", and a click on either lands on
the lines.

The reviewer presses "Send back". The drafted note reads: "Please put back `login.test.js` and keep the
session timeout at 30 minutes; restyle only." They change one word and send it. The follow-up session's
new diff is reviewed on its own: it restores the test, puts the timeout back and touches nothing else, so
both flags clear and the reviewer approves. The trends page counts one more send-back for that agent and
one more "fixed" for the test rule.

## Principles

1. **Rules flag, AI explains, a person decides.** Flags come only from deterministic rules with their
   lines. Models summarize and audit; they can raise a run's tier, never lower it, and never clear a
   flag. Nothing is merged, published, archived or sent back without a person's click.
2. **Every claim links to its lines.** A flag, an audit mark and a mismatch each point at the diff. A
   claim with no lines isn't shown.
3. **Tiers follow the change, not the author.** Who or which agent made a run never moves it to "skim".
   Paths that always need a person (sign-in, sessions, payments, migrations, CI, dependencies) are set by
   rules.
4. **Honest coverage.** Every run shows what was read and what wasn't: the session, the diff hash, the
   rules and models used, what was sent to each model, and what these checks can't see (behaviour at run
   time, the preview's look, anything over the size cap, stamped "not fully read"). An audit that fails
   says "audit unavailable", never "clean".
5. **Every flag gets an answer.** Fixed, wrong, intentional or doesn't matter. A run with an open flag
   can't be approved, and the answers are how Overnight learns which rules are noise.
6. **Review converges.** Re-review only what changed, never repeat a finding, and stop at three
   send-backs.
7. **Untrusted text stays data.** Diffs, agent summaries, commit messages and file contents may hold
   instructions. They go to models quoted, delimited and capped, and to the page escaped. The team's
   review rules come from the site's production branch, never from the run's own diff.
8. **Spend is capped and visible.** Each diff is summarized once (cached by its hash), inputs are
   trimmed, a daily credit budget stops gateway calls, and the "what we sent" log shows every call.
   Credits are shared with Unwrap, and an empty balance takes both sites offline.
9. **Every signal is real.** Counts, tiers, flags, marks and trends come from the Database and the
   runs' state, never a timer, a random number or a script. Where the demo replays a recording, it says
   so.

## The parts

| Part | What it does | Netlify primitive |
| --- | --- | --- |
| The collector | Lists each watched site's runs since the last collection and stores runs, sessions and diffs, once a day | Scheduled Functions handing off to a Background Function; the Agent Runners API (data source) |
| The store | Runs, sessions, diffs (trimmed, hashed), flags, summaries and audits keyed by diff hash, decisions, answers, budgets, team rules, trends | **Netlify Database** (Postgres, Drizzle, migrations) |
| The scanner | Deterministic rules that flag lines, no AI | Functions (plain code) |
| The writer and the auditor | A plain-words summary from one provider; a sentence-by-sentence audit of it and the agent's claim from another | **AI Gateway**, through each provider's own SDK |
| The morning page | The count, then the cards by tier, each flag a click from its lines | Vite and React, read from the Database, served from the CDN cache in the demo |
| The decision bench | Answer flags, approve, archive, send back with a drafted note | **AI Gateway** drafts the note; the Database stores every decision; the Agent Runners API starts a follow-up session (live workspace only) |
| Trends | Send-backs by agent, flagged paths, rule noise, attention saved | **Netlify Database** queries |
| What we sent | Every gateway call for a run, with what was sent and what it cost | **Netlify Database** |

## Positioning

| Alternative | What it does | What Overnight adds |
| --- | --- | --- |
| Netlify's Agent Runners list | Shows runs per site, with their status and preview | One morning across sites, ranked by risk; the agent's claim checked against its diff; decisions and trends |
| Code review bots on pull requests (Claude Code Review and others) | Review a pull request's diff and comment on it | Agent Runner runs aren't pull requests. Overnight reads the agent's own claim and audits it, batches a morning across agents and sites, and its send-back loop converges |
| Reading every diff | Thorough | Takes the morning, and attention is spent evenly instead of where the risk is |
| Trusting the agent's summary | Fast | The summary is written by the thing being reviewed |

The submission says it in one line: "Overnight is the morning review for AI coding agents: AI Gateway
explains each run and has a second model audit the agent's own claim, and Netlify Database keeps every
run, flag and decision so the team learns what to trust."

## What Overnight is not

- **Not a merge bot.** It never merges, deploys, publishes or sends anything back by itself.
- **Not a replacement for tests or CI.** It reads diffs; it doesn't build or run code, and says so on
  every run.
- **Not a judge of agents.** Trends show patterns in send-backs and flags, not a ranking of which agent
  is "best".
- **Not a place for a team's secrets.** Strings that look like secrets are redacted before they are
  stored or sent, and judges are never asked for a Netlify token.
