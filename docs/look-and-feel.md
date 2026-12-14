# Look and feel

How Overnight looks and moves, and the rules that keep every screen in that style. The pages of
`overnight-pim` follow this page. **A screen that departs from it changes this page in the same PR, or
doesn't merge.**

**Status (Dec 7):** v2, Night Chart (below). v1 (Dec 5): Pim chose the direction on Dec 5 from a design exploration with the UI UX Pro
Max skill: **A, First light**, in the **Indigo** palette, over B (Slate console, the skill's first
suggestion) and C (Morning edition), and over the Ember, Daybreak and Blue ink palettes. The boards are
on the design canvas "Overnight design directions". Phase 2, task 1 (Dec 5) built the tokens
(`src/tokens.ts`, held to the Colour table by a test), the MUI theme, the fonts, the top bar, the "how it
works" drawer and the dawn frame; the screens are placeholders until Phases 3 to 5. Phase 4, task 1 (Dec 6) built the morning and a run's
page from the read routes: on a card, flags of the same rule share one link with a count ("payments-path ×2");
in a diff, the selected lines carry a 6px `--one` edge and a stronger tint, and ligatures are off so the
text is exactly the diff's.

**Night Chart (Dec 7).** Pim restyled the app from an "Information is Beautiful" reference set, chosen
from three directions on the design canvas "Overnight, infographic direction (experiment)" (A, Night Chart,
over B, Daybreak, and C, Headline Poster). The page is a night sky that lightens as runs are cleared; coral,
amber and mint are the three tiers and nothing else; periwinkle is the one interactive colour; numbers are
large and thin (Outfit 200). The app follows the canvas's screens, with the app's own words, except three
pictures Pim left out: the timeline of the night ("The night, run by run"), the AI Gateway stat strip, and
the "3 of 5 files went to two models … 0.55" hero; and, after Pim's review on Dec 7, the morning's
"collected" eyebrow, the tier chart's caption, the run's three steps, Try's eyebrow and the top bar's
workspace pill. What each screen gained:

- **The morning:** a hero beside the count by tier drawn as capsule bars on one scale, their bottoms on one
  line (each bar a filter, look closely glowing); each card shows what the agent says, struck where the audit doesn't support it,
  the flags as chips, and a +/− bar on the morning's shared scale (square root of lines changed).
- **A run:** the flags in a panel (the canvas's three steps above the tabs were taken out on Pim's word).
- **Gateway Log** (the top bar's name for `/sent`, Pim, Dec 7): the list as a bar table (twin token bars,
  a credit capsule, one dot per call, hollow for a refusal), capsule filters and pill tabs, "Every call"
  first and shown by default, "By run" second; each model family in its own colour (GPT sky `#8FD3FF`,
  Claude lilac `#F4A6FF`, Gemini lime `#D2F59A`), so the writer and the auditor read apart. A run's page
  adds "Where the diff went" in four steps.
- **Try your own diff:** the headline "Paste a diff and see what Overnight would flag" (the second half in
  amber), today's tries as dots, a size meter under the diff, "Where your paste goes" beside
  the form, and the review as three panels (flags, the claim audited, in plain words).
- **The self-check:** before and after the change as capsule bars per measure, the setup strip with the
  changed prompt marked, the exam as a grid of cards (a miss outlined in coral), earlier scores with dots.

The clickable mockup still shows the older layout, in the First light colours.

**The reference** is the clickable mockup in [mockup/index.html](mockup/index.html): open it in a
browser. Where this page and the mockup differ, this page wins. The mockup's shortcuts are listed under
"Mockup only" below.

## The idea

**The night shift hands over to the morning.** Overnight opens at the end of a night of agent work: a
dark, quiet page. Each run the reviewer clears brings the morning a little closer: a progress bar fills
from periwinkle through mint toward first light, and the page's ground lightens from night toward indigo. When the last run
is cleared, the page is as bright as it gets and says so.

It is a work tool first. The look never slows a reviewer down: the risk is read in a second (three
tiers, three colours), every claim is one click from its lines, and the only motion is the light
changing.

| Screen | What it is | What makes it Overnight |
| --- | --- | --- |
| The morning | The count by tier, the progress of the morning, the cards grouped by tier | Three big tier buttons that filter; the ground brightening as runs are cleared |
| A run | The agent's story checked sentence by sentence, the flags, the lines, the decision | Unsupported sentences struck through in the "look closely" colour; Approve locked until every flag is answered |
| Send back | Three steps: the note, the follow-up, the decision | Only the new diff is checked, against three named checks |
| Trends | What the mornings teach: tiers by morning, flagged paths, noisy rules, send-backs by agent | Every number is a count of rows, and says so |
| AI Gateway (what we sent) | Every AI Gateway call, as a list by run or by call, and a run's own calls | The exact text, the model, the tokens and the credits |
| How it works | A drawer on every page | Names the primitive behind each part of the screen |

## Rules

1. **Every signal is real.** The counts, tiers, flags, audit marks, progress, the brightening ground and
   every trend come from the Database and the runs' state, never a timer, a random number or a script.
   The ground brightens only when a decision row is written. Where the demo replays a recording, the
   screen says "Recorded replay" (REVIEW.md rule 10).
2. **Risk first, in three colours.** Look closely (coral), one look (amber), skim (mint). Each colour
   means its tier and nothing else. Colour is never the only sign: every tier also has its word, and
   every audit mark its icon and its word ("Supported", "Not supported", "Can't be checked from the diff").
3. **Every claim lands on its lines.** A flag, an audit mark and a "leaves out" note each show their
   file and lines and open the diff there in one click.
4. **A person decides, visibly.** Approve, archive and send back are buttons a person presses; nothing
   happens on its own. Approve stays disabled, with the reason beside it, until every flag is answered.
5. **Honest coverage on every run.** "What this review read" is one tab away from every decision (the run's
   "Session" tab): the diff hash,
   the files read, the rules version, the two models, what isn't checked, and a link to what was sent.
6. **Untrusted text looks like data.** Diffs, the agent's claim and file names are set in the mono font
   inside an inset panel, escaped, and never styled by their own content.
7. **Phone first.** Designed at 375px, checked at 1280px. No sideways scroll at any width; a diff
   scrolls inside its own box.
8. **Our own look.** The palette and the big thin numbers are inspired by infographic posters (Night
   Chart, Dec 7); no logo, mark, chart or proprietary font of anyone else's is used, and no other company's
   design is copied. Fonts are under the
   Open Font License.

## Colour

A night sky, three signals, one interactive colour. One meaning per colour. This is Night Chart, the default; Day, below, is its light theme. Tokens are CSS custom properties on
`:root` and the same values in the MUI theme (`createTheme`); components use the theme's semantic names,
never raw hex.

| Token | Hex | Meaning |
| --- | --- | --- |
| `--ground` | `#0F0C2A` | The page at the start of the morning (night); also the top of the sky's fixed wash |
| `--dawn` | `#2F2A62` | The page when every run is cleared (indigo before dawn); the ground moves between the two |
| `--surface` | `#221C52` | Cards, panels, the top bar's pills |
| `--raised` | `#2F2A62` | Hover, the current nav item, pressed toggles; the header's rule |
| `--inset` | `#171338` | Data panels: the agent's claim, diffs, what we sent |
| `--line` | `#463CA3` | Borders and rules |
| `--ink` | `#FFFFFF` | Headings, key numbers |
| `--body` | `#F2F1FF` | Body text |
| `--muted` | `#C9C7EE` | Secondary text, meta |
| `--faint` | `#A9A6D9` | Labels, line numbers, quiet meta |
| `--skim` | `#61FEC3` | The skim tier, "supported", approved, added lines (mint) |
| `--primary` (also links) | `#9C98FF` | Filled buttons (with `--ground` text), outlined buttons' edge, links, line references, focus rings, tab indicators, the start of the progress bar (periwinkle) |
| `--first-light` | `#00FFD9` | Only at the end of the progress bar |
| `--look` | `#FF7488` | The look closely tier, "not supported", removed lines |
| `--look-text` | `#FF8FA0` | Struck-through claims and text in look-closely panels |
| `--one` | `#FFBF73` | The one look tier, "what the claim leaves out" |
| `--one-text` | `#FFD49E` | Text in one-look chips |

Tier fills are the tier colour at 13 to 15% opacity, and tier borders at 40 to 45%.

**Contrast (checked Dec 7, WCAG 2.2):** every text token passes 4.5:1 on every surface, the brightest ground
(`--dawn`, the same as `--raised`) included: `--muted` 7.9:1, `--faint` 5.6:1, `--primary` 5.1:1, `--look` 5.0:1,
`--look-text` 6.0:1, `--skim` 10.1:1, `--one` 8.0:1 there, and more on `--ground`, `--inset` and `--surface`.
`--look-text` on a look-closely fill is 5.0:1 or more. A filled `--primary` button has `--ground` text (7.5:1).
`--look` was moved from the reference's `#FC6379` to `#FF7488` so coral text passes on `--raised` too.

## Day (the light theme, Dec 14)

Pim asked on Dec 14 for a switch between the dark theme and a light one. Night Chart (Colour, above) stays the
default; a sun button at the right of the top bar switches every page to Day, and a moon switches back. The
button's label names the theme it switches to ("Switch to the light theme"). The choice is kept in this browser
only (`localStorage`, `overnight:theme`), never sent to the server, and `public/theme.js` applies it to `<html>`
(`data-theme="light"`) before anything draws, so a day page never flashes night.

Day keeps every token's name and meaning, so components don't change: they read the custom properties, and the
theme sets them on `:root` (`src/tokens.ts`, `night` and `day`; one MUI theme each in `src/theme.ts`). It is a
near-white page with near-black text. Pim found the first try (a lavender page with Daylight's text) washed out,
so Day holds every text token to **7:1 (WCAG AAA) on every Day surface**, and leads and asides are set in Outfit
400 by day instead of 300 (`--weight-light`), since dark text on a light page reads thinner. The tiers keep their
hues, darkened until their text passes; tier fills are each tier's shade at 10%, and borders at 40 to 45%. The
ground still moves as runs are cleared, toward white. The briefing sheet and the pop-up stay in Daylight in both
themes, and the email in Paper.

| Token | Hex | Meaning |
| --- | --- | --- |
| `--ground` | `#F3F2F9` | The page at the start of the morning; also the top of the sky's wash |
| `--dawn` | `#FBFBFE` | The page when every run is cleared |
| `--surface` | `#FFFFFF` | Cards, panels |
| `--raised` | `#E8E6F2` | Hover, the current nav item, pressed toggles; the header's rule |
| `--inset` | `#F7F6FB` | Data panels: the agent's claim, diffs, what we sent |
| `--line` | `#D3D0E4` | Borders and rules |
| `--ink` | `#0D0B24` | Headings, key numbers (15.6:1) |
| `--body` | `#232040` | Body text (12.6:1) |
| `--muted` | `#37345A` | Secondary text, meta (9.5:1) |
| `--faint` | `#47446A` | Labels, line numbers, quiet meta (7.4:1) |
| `--skim` | `#00523B` | The skim tier, "supported", approved (7.5:1) |
| `--primary` (also links) | `#3B34B5` | Buttons, links, focus rings, tab indicators (7.3:1; a filled button's `--ground` text 8.1:1) |
| `--first-light` | `#00524A` | The end of the progress bar, and its label (7.4:1) |
| `--look` | `#8C122C` | The look closely tier, "not supported" (7.6:1) |
| `--look-text` | `#7A0E25` | Struck-through claims and text in look-closely panels (8.9:1; 7.5:1 on its fill) |
| `--one` | `#683E00` | The one look tier, "what the claim leaves out" (7.5:1) |
| `--one-text` | `#5C3700` | Text in one-look chips (8.5:1; 7.3:1 on its fill) |

**Contrast (checked Dec 14, WCAG 2.2):** the figures are the lowest on any Day surface, which is `--raised`;
`test/tokens.test.mts` holds every text token to 7:1 on every surface, and the page check runs its AA contrast
pass in Day too. The model names on the Gateway Log take darker shades by day (`--model-gpt` `#08507F`,
`--model-claude` `#73207C`, `--model-gemini` `#3B5708`, 6.7:1 or more).

## Daylight (the briefing sheet, Dec 8)

Pim asked on Dec 8 for the briefing pop-up to follow Night Chart but in a light theme, so it stands apart from
the night pages under it, narrower, over a backdrop that recedes. The sheet (the pop-up and `/briefing`) now
uses these tokens (`src/tokens.ts`, `daylight`); the email keeps Paper, below. The tier bars use the night's
coral, amber and mint as graphics, always with their number and name; text takes the darker shades here.
Contrast is on white, then on `--day-sky`, the darkest daylight surface.

| Token | Hex | Meaning |
| --- | --- | --- |
| `--day` | `#FFFFFF` | The sheet |
| `--day-wash` | `#F7F6FF` | The tier chart's ground |
| `--day-sky` | `#EFEDFF` | The band and "The bigger picture" |
| `--day-line` | `#E2DFF7` | Borders and rules |
| `--day-ink` | `#15123A` | Headings, numbers, run titles (17.8:1; 15.5:1 on sky) |
| `--day-body` | `#3D3A63` | Body text (10.6:1; 9.2:1) |
| `--day-muted` | `#5E5A86` | The kicker, notes (6.4:1; 5.6:1) |
| `--day-accent` | `#4B45C6` | "Morning briefing", the bullets, links' hover, the focus ring (7.1:1; 6.2:1) |
| `--day-look-text` | `#B4233A` | Look closely's name, the struck claim, the flag chips (6.5:1; 5.5:1 on its fill) |
| `--day-look-fill` | `#FFE6EA` | The struck claim's and the chips' fill |
| `--day-one-text` | `#8A5300` | One look's name (6.3:1; 5.5:1) |
| `--day-skim-text` | `#04775A` | Skim's name (5.5:1; 4.8:1) |

The sheet: a sky band with the mark, "Overnight" and the line; the kicker in 0.14em caps; the headline in
Outfit 400; the runs by tier as three capsule bars on one scale (their bottoms on one line, look closely
glowing), each with its number in Outfit 200 above and its name and meaning below; the top item as a 20px card
without the email's picture, its flags as outlined capsules; round bullets; "Open Overnight →" as a periwinkle
capsule. The pop-up is at most 680px wide over a backdrop of the night at 85% with a 6px blur.

## Paper (the briefing email)

The morning briefing is the one surface on white, from Pim's mockup of Dec 6: the same sheet in the pop-up a
visitor sees on arrival, on `/briefing`, and in the email. It keeps the palette: the mark on a `--ground` band,
the tiers in their colours, and indigo (`--dawn`) for the kicker, the bullets and the button. Tokens are in
`src/tokens.ts` (`paper`), and the email writes the same values (`netlify/lib/email.mts`, `MAIL`, held to them
by a test).

| Token | Hex | Meaning |
| --- | --- | --- |
| `--paper` | `#FFFFFF` | The sheet, and the email's page |
| `--paper-wash` | `#F5F6FB` | The tier tiles |
| `--paper-tint` | `#EEF0FB` | "The bigger picture" |
| `--paper-line` | `#E3E6EE` | Borders and the footer's rule |
| `--paper-ink` | `#11151C` | Headings and run titles (18.3:1 on white) |
| `--paper-body` | `#3F4656` | Body text (9.5:1) |
| `--paper-muted` | `#5B6475` | The kicker, notes, the footer (6.0:1) |
| `--paper-accent` | `#262B78` | Indigo (First light's `--dawn`, kept for the sheet): "Morning briefing", the bullets, the button (white on it 12.4:1) |
| `--paper-skim` | `#2E51ED` | The skim number, and the focus ring on white (6.0:1) |
| `--paper-look` | `#E0532E` | The look-closely number only: large text (3.9:1, 42px bold) |
| `--paper-look-text` | `#9A3412` | The struck claim and the flag chips' text (6.2:1 on its fill) |
| `--paper-look-fill` | `#FDE8E1` | The flag chips |
| `--paper-one` | `#C47F00` | The one-look number only: large text (3.3:1, 42px bold) |

The pictures are the mark, "the top item" (a stack of code windows on an indigo glow, decorative) and a small
bar chart for "the bigger picture", as SVG in `public/email/` for the pages and as PNG at twice their size for
the email, which most mail apps show where they don't show SVG (`node scripts/email-art.mjs`). All three have
empty alt text: they decorate, and the words beside them say everything.

## Type

| Role | Font | Use |
| --- | --- | --- |
| Headings | **Outfit** 400 and 500 | Page titles 400, one size on every tab (34 to 56px, `clamp`, −2.5%; a run's title, which can be long, 28 to 44px), each with one lead line under it (18px, 300, muted, at most 680px wide, 12px below); section titles and card titles 500, 17 to 22px (Pim, Dec 8) |
| Numbers | **Outfit** 200 | The tier counts (52px) and the totals on Trends and the self-check (40 to 44px): large and thin. Small numbers stay in body weight |
| Body | **Outfit** 400, 500 and 600 | Everything else, 15 to 18px; never below 13px. The paper sheet keeps 700 for its headings |
| Data | **JetBrains Mono** 400 and 500 | Diffs, file paths, rule IDs, agent names, times, hashes, counts of lines |

All three are under the Open Font License, self-hosted: bundled by Vite from the `@fontsource` packages
(WOFF2, `font-display: swap`) and served from the app's own origin, never inlined, so the content security
policy allows fonts from `'self'` only (the mockup loads them from Google Fonts). Line height 1.45 to 1.5 for body text,
1.02 to 1.25 for headings. Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`.

## Shapes

- Radius 14px for cards and panels, 8px for nav items and code chips, 999px for buttons, pills and the progress bar.
- Borders 1px `--line`. Cards lift 2px and their border brightens to `--muted` on hover.
- Touch targets at least 44px tall; buttons are capsules with 22px side padding.
- Icons are simple inline stroke SVGs (2px stroke): a tick, a cross, a warning circle. No emoji.
- The mark: a half sun rising over a horizon line (amber arc, mint horizon), with "Overnight" in Outfit
  500.

## Motion

- The ground's colour moves over 700ms when a decision is stored; the progress bar's width over 600ms.
- Hover and press: 180ms colour and lift.
- A new section (the follow-up, the approved state) rises 8px and fades in over 300ms.
- With `prefers-reduced-motion: reduce`, nothing moves: colours and widths change at once.
- No animation blocks a click, and nothing moves on its own.

## The top bar

On every page: the mark and name (to the morning), the nav (Morning, Trends, Gateway Log, then after a thin
`--line` divider the extras Try your diff and Self-check, then How it works; the story's tabs first, Pim, Dec 8; on demo pages "Start the demo over" at the right, styled as a tab; then the theme switch, a sun or a moon, Day above), and a pill naming the workspace and site ("Demo workspace · Pinecone & Parol", or "Live
workspace" with "Signed in as reviewer" when Pim is). The current page's nav item is on `--raised` with
`aria-current="page"`. At 375px the nav wraps under the mark. Because the pill names the workspace, no page
puts a kicker ("What we sent · demo workspace") over its heading (Pim, Dec 6); each starts with its `h1`, and
only the home page keeps its one-line tagline.

## Screen by screen

### The morning (`/demo`, `/live`)

- **The greeting.** No kicker: the top bar already names the workspace. The headline, "Good morning.
  Here's what your agents did overnight." (or "Quiet night: nothing to review."), then one line with the
  count and how the review was made: "10 runs finished while you were away. Each one was flagged by rules,
  explained by one model and checked by another, so you know where to look first." (When the budget is spent or
  the gateway is off, only "10 runs finished while you were away, sorted by how closely each needs reading.")
  (Pim, Dec 6: the old
  "Good morning. 10 runs came in overnight." read too punchy.)
- **The tier buttons.** Three buttons, one per tier: the count in Outfit 200 at 52px in the tier's colour, centred
  beside the tier's name and a hint ("Read every flag", "A glance at each flag", "Approve in seconds").
  Pressing one filters the cards to that tier (`aria-pressed`); pressing it again shows all.
- **The progress bar.** Runs cleared out of the morning's total, `role="progressbar"`, filling from
  `--primary` through `--skim` to `--first-light`, with "4 of 10 cleared" in mono beside it.
- **The cards**, grouped under a heading per tier (a dot in the tier colour, the tier's name and why
  runs land there). Short on purpose (Pim, Dec 6, from compact reference cards): the claim itself, the
  audit's sentences and the summary are on the run's page, one click away. Each card: the tier as a word
  in its colour (no chip, no dot), and the agent and the time on the right; the ask as the title,
  two lines at most; then three label and value rows, the labels in mono caps: **Audit** in a few words
  with its icon ("A claim the diff doesn't support" with a cross in `--look-text`, "Every sentence
  supported" or "Nothing contradicted, N can't be checked" with a tick in `--skim`, "The claim leaves
  something out", "Unavailable", "Not made yet", "No changes made"); **Flags**, each rule a mono link in
  its severity's colour that opens the diff at its lines ("payments-path ×3"), or "None"; **Changes**, the
  line counts (+ in `--skim`, − in `--look`) and file count. Then Preview, when there is one, and
  **Review**. A cleared card dims to 60% and says "Approved" or "Archived".
- **How this morning was read**, one quiet block under the cards (it was a box beside the greeting until
  Dec 6): collected when and from how many sites, each site's team rules (its rules file, read from
  production, with how many sensitive paths, excluded paths and notes, or why it is ignored), the rules
  version and count, the writer and auditor from two providers through AI Gateway, and links to what was
  sent and what it cost, and to this morning's briefing.
- **States.** Quiet night (no runs: the headline says so and the tier buttons show 0); waiting (a run
  still working: a muted card "Still working, picked up next morning"); failed or cancelled runs (a card
  with the run's state and no tier); collection failed (a banner with the reason, for example "the token
  has expired", above the last good morning); explained tomorrow (the day's AI budget spent: the card has
  its flags and tier, and "Not made yet" as its audit, and an amber banner above the tier buttons says
  "Today's AI budget is spent: N runs not explained or audited yet. Rules still flagged them;
  the next collection tries again."; on the run, the story says why it isn't audited, the budget or the gateway
  being off, and a note drafted from the rules says the same); all cleared (the
  ground at `--dawn`, the bar full, and "All 10 cleared. Have a good day.").

### A run (`/demo/runs/:id`)

- **The head.** The tier as a word in its colour (and "Open the preview" when there is one), then the ask
  as the page's `h1`. Since Dec 8 (Pim) the agent, site, file count and line counts are left off the head:
  the card on the morning and the Files changed tab already say them. Switching to Files changed keeps the
  page still; only choosing lines (a flag, an audit mark, a file) brings the diff into view.
- **Tabs** above the left column (Pim, Dec 6), MUI Tabs with a `--primary` indicator, scrolling sideways
  inside themselves at 375px: **Agent** (with a coral count of the sentences not supported), **Summary**,
  **Files changed** (with the file count; "Files" at 375px, so all four fit) and **Session**. The page opens on Agent, or on Files changed when
  the link carried lines (a flag on the morning). Choosing lines anywhere, a flag, an audit mark or a file,
  switches to Files changed and lands on them.
- **Agent: the story, checked line by line.** An ordered list of the claim's sentences, each with a
  tick ("Supported"), a cross ("Not supported") or a muted warning ("Can't be checked from the diff", for
  what the agent ran, why, or what was already true), the sentence, and its files and lines in mono.
  Unsupported sentences are struck through in `--look-text`. Under it, when the audit found one, **what
  the claim leaves out** in an amber-ringed panel, with the files and values in code.
- **Summary**: the writer's summary in plain words, with what it didn't touch.
- **Files changed: the lines.** One button per file at the top (since Dec 8, Pim), then the diff of the
  selected flag in an inset, scrollable box: line number, sign and text in mono; removed lines with a coral
  edge and tint, added lines with a mint edge and tint.
- **Flags** (beside on wide screens, below on phones): each flag is a button with its rule, "person" or
  "look", and its reason, which shows its lines; under it the four answers as toggle buttons: Fixed,
  Wrong, Intentional, Doesn't matter ("Fixed" only after a send-back's checks pass). The heading counts
  the open flags.
- **The decision.** "Send back with a note" and **Approve**, disabled with "Answer every flag before
  approving" beside it until every flag is answered. Archive is a quiet text button.
- **Session: what this review read.** The diff hash, the files read (or "not fully read" with the files left
  out), the rules version, the two models, "Not checked: behaviour at run time, how the preview looks",
  and the link to what was sent.
- **States.** Audit unavailable (the story shows "Audit unavailable: the second model's answer didn't
  check out", and the run is look closely); not fully read (an amber banner naming the files left out);
  an approval voided by a new session ("A new session arrived after your approval. Look again."); a
  failed run (a red-tinted note, "The run ended in an error. Look at it on Netlify before anything
  else"); a cancelled run ("cancelled before it finished, so it has no tier"); a run still working ("picked
  up by the next morning's collection"), whose flags say "Not read yet" rather than "No flags"; not
  audited (why: today's budget, the gateway off, or a call that didn't go through). A failed run with no
  diff stored says "None stored" and is never called "not fully read".

### Send back (on the run, under the decision)

Built inline on the run's page (Phase 4, task 3) rather than on its own path, so the flags, the lines and
the note stay on one screen. Since Dec 8 (Pim) the note opens in a pop-up over the run ("Send back to Codex": the
note, the reason to save, the line on billing, then Send and Cancel), with the note's field focused; Escape,
Cancel or a click outside closes it. It stays open through all three steps, numbered at its top: once sent it shows the follow-up and its three
checks, then, with the flags cleared, Approve in the pop-up; once approved, "Approved." and "Open Trends →". A
failed check offers "Send back again" there. Close leaves the follow-up shown on the page. Each step shows only what decides the next click (Pim, Dec 8): the note leads, with
the characters and team notes in one muted line, the reason to save behind "+ Save a reason for next time" and
the billing line beside Send; the steps are numbered pills, the current one filled; the follow-up is a round tick with "Codex fixed it."
and one line (a failed check says what failed), the agent's words as a quote and the session in one muted
line, with Approve; the only ticks are that result's and the approval's; once approved, only "Approved." with one line and "Open Trends →" as the main
button. Three numbered steps across the top: Draft the note, Review the follow-up,
Decide. In the live workspace the morning shows the reviewer's sign-in (a passphrase), and the run's
send-back says whether real send-backs are on. Coming back to a run shows the latest send-back and its checks again; after a failed check the button reads "Send back again".

1. **The note.** A labelled textarea with the drafted note ("Drafted through AI Gateway from the 2 open
   flags. Yours to edit."), chips for the flags it cites, and a character count out of 2,000. The button
   "Send back to Claude", with "In the demo this plays a recorded real session. Nothing is billed." In
   the live workspace: the day's remaining send-backs and the round ("Round 1 of 3"). The team's notes ride
   along at the end of the note, under "Also, as the team asks:", with a line saying where they come from.
   Below it, an optional one-line field, "Save a reason for next time", kept for that person only and
   saved only when the note is sent.
2. **The follow-up session.** "Recorded replay" in the demo, the size of its own diff, and the three
   checks, each with a tick or a cross: **Fixed**, **No new flags**, **Nothing else**. Then the flags it
   cleared.
3. **Decide.** "Approve the run", with "Overnight never merges or publishes. Approving records your
   decision." Then the approved state: the mark, "Approved. 1 of 10 cleared." and what trends will
   count, with a link to the next run.

States: refused (the plain message for `busy`, `slots_full`, the daily cap or `credits`, with nothing
sent); a check failed (the card stays open, naming what failed); round 3 used ("Three rounds: step back
and rethink the approach.").

### The judge's path (Pim, Dec 8)

A judge gets no tour, so each key step says where the story goes next, in one quiet "next" panel
(`NextStep`: `--surface`, a `--line` edge, a mono label in `--first-light`, one line and an outlined button):

1. **The pop-up's button** opens the riskiest run (above). On the demo morning, for anyone who closed it, a
   "Start here" panel under the heading opens the same run until it is decided.
2. **On the run, at the top of the flags** (Pim, Dec 8): while a flag is open, one line on `--raised`, "Answer
   each flag, or send the run back so the agent fixes them. Approve unlocks once none is left open.", and two
   choices side by side: "Answer each flag" (outlined; moves focus to the first flag's buttons) and "Send back
   with a note" (filled; drafts the note at once and brings its field into view, focused), so nobody has to
   scroll past the flags to find the send-back.
3. **After a clean follow-up** (all three checks passed and no flag open): "The flags are cleared and nothing
   new came up. Approve the run to finish." with "Go to Approve ↑", which scrolls to Approve and focuses it;
   beside Approve, "The follow-up came back clean. Approve it to finish."
4. **After approving:** "Open Trends →", for which agents get sent back and which areas keep getting flagged.
5. **At the end of Trends:** "Open the Gateway Log →", every call behind the numbers and its cost.
6. **At the end of the demo's Gateway Log:** "Extras": Try your diff and Self-check. "Start the demo over", at the
   top bar's right on every demo page (styled as its tabs), forgets the visitor's own clicks and reloads the morning with the pop-up.

### Trends (`/trends`)

- The heading "What the mornings are teaching you" and one line: every decision and answer is a row in
  Netlify Database, counted here.
- A range toggle (7 or 14 mornings), shown only when there are that many mornings.
- Four totals: runs reviewed, send-backs (and how many converged in one round), flags answered, audit
  catches.
- Four panels: runs by tier for each morning (stacked bars in the tier colours, from two mornings up,
  with a table of the numbers), paths that keep getting flagged (bars, by folder, with runs and flags
  beside them), which rules are noise (each rule's answers as a stacked bar of fixed `--skim`,
  intentional `--muted`, doesn't matter `--one` and wrong `--look`, 2px gaps between segments and the
  counts written under each bar; tagged "Likely noise" when it has at least two answers and more than half
  are "wrong" or "doesn't matter", "Too few answers to tell" under two), and send-backs by agent, with
  "Patterns, not a ranking".
- Attention saved, in one line: skim runs cleared, times 5 minutes, with "an assumption, not a
  measurement".
- A workspace switch (Demo, Live) beside the range toggle.
- Every chart has a text equivalent (a table or the numbers beside the bars) and a title on each bar.
- **Only real rows.** In the demo workspace the trends count the demo morning and this visitor's own
  answers and decisions, and say so; a panel with too little data says "Not enough mornings yet" instead
  of drawing a chart. Built (Phase 5, task 1, Dec 6): the tier colours are fixed by Rule 2, so their
  bars always carry a table, and the answer colours were run through the dataviz palette check on
  `--surface` (adjacent pairs pass for colour-blind readers; fixed and intentional are close for full
  colour vision, so every segment has its count in words).

### AI Gateway (`/sent`, and a run's calls at `/runs/:id/sent`)

The nav calls it **AI Gateway** (Pim, Dec 6; it was "What we sent"), and links to it say what it holds
("AI Gateway: what we sent, and what it cost").

**`/sent`, the list** (Pim's mock of Dec 6, after GitHub's pull request list): the heading "AI Gateway"
and one line; the totals in one line (calls, credits, tokens in → out, answered and how many didn't check
out or weren't sent, and the providers); then one bordered list. Its bar holds two MUI tabs, **By run**
(the default: one row per run, its summary and audit together, and one row each for the calls with no run,
such as this morning's briefing) and **Every call**, each with its count, and, behind a divider, four
filters (Purpose, Model, Run, and the order: newest, oldest, most credits), kept in the address. Under the
bar, column headers in small caps that line up with the numbers: Run (or Call), Tokens in → out, Credits,
Calls (or Time). Each row: a tick, a cross or an amber warning (answered, an answer that didn't check out,
not sent by the budget; said in words for screen readers), the title, linked to the run's calls, and one
quiet line of the purposes in small caps, the models in mono and the time, plus "1 answer didn't check out
and was asked again" in coral when the gateway's one retry fixed it. At 375px only Credits stays on the
right and titles wrap to two lines. A line under the list says an answer that didn't check out is still
billed, and listed.

**A run's calls** (`/runs/:id/sent`): a link back to every call, then one card per gateway call: the purpose (summary, audit, note), the provider and model, the prompt
version, the tokens and credits, the time and the outcome; then the exact data blocks sent, in an inset
mono panel, with redactions shown as `[redacted: secret]` and excluded files listed as "not sent". Cards
side by side are the same size: their facts in three even columns and the data in a fixed-height panel
(Pim, Dec 8). Above the cards, "Where the diff went". **What this review read** (the session, the diff
hash, the rules version, the writer and auditor, the cost, the files read, "not fully read" and **Not
checked**) is on the run's Session tab, no longer repeated here (Pim, Dec 8). A call refused by the budget
says "Not sent: today's AI budget was spent" and shows no text. A call reused from the cache is marked
"Reused".

### The self-check (`/self-check`)

Built (Phase 6, task 1). "How good is the reviewer": the ten seed runs as an exam, scored on the current models
and prompts. The heading and one paragraph on what is scored, then a line saying the diffs are stand-ins until
the real seed runs exist. The latest score: its date (mono), an amber note when it is incomplete, the comparison
with the score before it (coral "Worse than … Don't ship this change.", mint "Better than …" or "The same as …"),
four totals (planted risks caught, false alarms, claim verdicts right, cost) and the writer, auditor, prompt
versions, rules version and eval set. Then run by run: what was written down, what Overnight did, and the result
in words ("Caught", "Missed", "Clean, no alarm", "False alarm", "Not scored"), with each miss in plain words.
Earlier scores in a list. With no score, the exam itself, and a line saying whether the self-check is on.

### The morning briefing (`/briefing`, the pop-up and the email)

Built (Phase 6, task 5), restyled on white on Dec 6 from Pim's mockup (Paper, above). One sheet: the dark band
with the mark, "Overnight" and "The daily review for your AI agents" (hidden at 375px); the kicker with the
morning's date in the reader's own time zone and "Morning briefing" in indigo; the headline "10 runs came in
overnight. 6 need a closer look." and one line. Three tier tiles on `--paper-wash`, the number large in its tier's
colour beside the tier and what it means. "The top item to review": a bordered card with the picture (hidden at
375px) beside the run's title linking to it, "The agent said:" with the unsupported sentence struck, "The audit
found:" with the mismatch, and its flags as coral chips. "Other notable changes": up to three runs with square
indigo bullets, each title linking to it with its main flags. "The bigger picture" on `--paper-tint` with the
chart, and a line saying whether the writer wrote it or the rules' flags were counted. Then "Start with the
riskiest run →" (the top item's run; Pim, Dec 8), with "Or open the whole morning" as a link under it; with no
top item, "Open Overnight →" to the morning. The email keeps "Open Overnight". A quiet night says so.

- **The pop-up.** The first thing a visitor sees: the sheet in a dialog over whatever page they arrive on, once
  a visit (the tab's session), never on `/briefing` and never on a quiet morning, with the workspace of the page
  they arrived on. It closes with its × button (top right of the band), Escape, a click outside, or any link in
  it, and doesn't come back that visit. Focus moves into it and back to the page when it closes; the headline is
  an h2, so the page under it keeps its one h1. Edge to edge at 375px.
- **`/briefing`.** The same sheet with the headline as the page's h1, and a link to the other workspace's
  briefing under it. The morning page's summary panel links to it ("This morning's briefing").
- **The email.** The same layout in tables with inline styles, on white, with the PNG pictures from the site's
  own origin; at 520px and narrower the tiles stack and the picture and the band's line are hidden. Its date is
  the morning in `BRIEFING_TIME_ZONE` (Manila when unset).

### Try your own diff (`/try`)

Built (Phase 6, task 2). "Review a diff of your own" and one paragraph; then, in plain words, where
the paste goes (AI Gateway, the two models, secrets redacted first, the call listed on the AI Gateway page by cost only,
never the code or its file names) and "Don't paste code
you can't share", with the 16 KB and 20-file caps. The form: "The diff" (a mono textarea with a live "N of 16 KB"
count that turns coral and says "too large to review" past the cap, which disables the button), the task and the
claim (both optional), and "Review this diff" with a line on the daily tries. While it runs, a status line. A
refusal is a coral alert with the plain message. The result: "The review" with the tier in its colour, the models and the
cost, and the tries left; an amber note when only the rules ran (and why); then "Flags, from the rules" and "The
claim, audited" side by side (one column at 375px), each line reference a link that marks its lines in the diff
below and scrolls to them, the claim struck in coral where it isn't supported and the mismatch in amber; "In plain
words" (the summary); and "The diff, as it was read (secrets redacted)", with the files the models never saw.

### How it works (a drawer from the top bar)

A side drawer (a bottom sheet at 375px) with one short section per part of the screen: what the rules
do, what the writer and the auditor do and through which primitive (AI Gateway), where every row lives
(Netlify Database), where the runs come from (Agent Runners, the data source), the MCP endpoint for agents (`/mcp`), what is fictional (the
shop, its people and the planted risks, which were planted on purpose), and the privacy notice.

## Every page's own states

Each page has a loading line ("Loading this morning…", a dashed panel in `--muted`) and a failed line
("Couldn't load this morning. Try again in a moment."), never an empty page standing in for a failed
read. The ground is set in `index.html` too, so a page never flashes white before its styles load. The
trends with no morning show one empty line per panel. `scripts/check-pages.mjs` opens every page in each
state (loading, failed, quiet, the live states from a real review, the budget spent) at 375px and 1280px,
reduced motion off and on, with a screenshot of each (Phase 5, task 4).

## Accessibility

- One `h1` per page; sections have headings; the skip link comes first.
- Real `<button>`, `<a href>`, `<label>` and `<textarea>`; toggles use `aria-pressed`; the progress bar
  has its value and label; icon-only controls have `aria-label`.
- Focus rings: 2px `--primary`, offset 2px, on every interactive element, MUI's buttons included (the theme
  puts the ring on `.Mui-focusVisible`, since MUI drops the outline for its ripple).
- A filled button is `--primary` with `--ground` text; an outlined button has `--ink` text inside a
  `--primary` edge; a text button and every link are `--primary` (5.1:1 or more on every surface).
- Contrast as in Colour above; tier meaning never by colour alone.
- Reduced motion respected (Motion above). No sound.
- Diffs are announced by line number and sign ("line 3, removed").

## Mockup only

The mockup is one static file for checking the look by eye, not the app:

- Its data is fixed and fictional (the ten seed runs as [data-dictionary.md](data-dictionary.md)
  expects them), and its trends use made-up numbers for 14 mornings so the charts have something to
  draw. The app shows only real rows (Rule 1).
- Its buttons change only what the page shows; nothing is stored, and the "send back" plays a scripted
  stand-in for the recorded session.
- It loads the fonts from Google Fonts; the app self-hosts them.
- Its models are named "model A" and "model B" until spike 4 picks them.
