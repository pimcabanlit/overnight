## Summary

<!-- What changed and why, with a link to the conversation or issue that asked for it.
     Name the build-plan task when there is one (for example: Phase 2, task 3). -->

## Testing

<!-- Pasted evidence, not "it works": the commands and their output, and links.
     A change to a prompt sent through AI Gateway, the scanner's rules, or the code that calls the
     gateway or starts a send-back also needs a measured call, with Pim's go-ahead if it spends credits
     (REVIEW.md). -->

- [ ] The repo's checks, once they exist (`npm run check`, `npm test`), with output
- [ ] The Deploy Preview builds, and its migrations apply; link:
- [ ] A screen change: screenshots at 375px and 1280px from the Deploy Preview
- [ ] An AI Gateway change: the models, tokens or credits used, time, and the result on the seeded diffs
- [ ] A migration: it applies on the Deploy Preview's database branch, and old code still works
      against the new schema

## Risk

<!-- The tier from REVIEW.md (Low, Medium or High) and the file that sets it.
     The highest tier touched wins; when unsure, go one tier up. -->

**Tier:**

- [ ] High tier only: `/security-review` run, and every finding answered below
- [ ] Nothing here deploys to production, starts an agent run, spends AI credits outside a cap, or
      changes an environment variable without Pim's go-ahead
- [ ] Merging doesn't publish production (auto publishing is locked); a production publish, by hand,
      costs 15 credits and needs Pim's go-ahead

## How to revert

<!-- Usually "revert this PR", plus anything extra: a corrective migration (applied migrations are
     never edited or deleted), an environment variable to restore, a token to rotate. -->

## Review findings

- [ ] Every review finding (the AI reviewer, `/security-review`, Pim) is fixed, or answered with a reason
