# "Is it live?" (12-30)

Branch `feat/product-hub-merged-reminder`, on top of [`CHANGED-PRD-NOTES.md`](CHANGED-PRD-NOTES.md). No migration and no
new model call.

A PRD's result is counted from its release day, and only its builder's word sets that. When the code has merged and
the stage has not moved, the Hub asks.

## How it works
- **Which code:** what Builder merged for the PRD, once none of its pull requests is open; and any merged pull request
  with the PRD's code in its **title**. "Copy for Claude Code" now tells the builder to put it there.
- **When:** three days after the last merge, so nobody is asked in the middle of the work. A stage moved by hand after
  the merge counts as knowing, so nothing is asked.
- **Who:** the person leading the PRD, in Decisions › Questions. Nobody else can mark it released.
- **Yes, it's live:** marks it released today. **Merged, not live yet:** asked again in a week. **More to build:** asked
  again after more of it merges.
- The card is taken back when the PRD is released, closed or handed to someone else (the new lead is asked).
- GitHub is asked once an hour at most, with one search. If it can't answer, only Builder's work is seen.

## Limits
- A pull request whose title has no PRD code is not seen, unless Builder made it. One that names a PRD in passing in
  its title counts as its work; "More to build" quiets it.
- Only the monorepo is searched, 30 days back.
- PRDs imported from the old Roadmap are released there, so they are not asked about.
- It runs on the Hub agent's tick, so nothing is asked while the agent is off.

## Test
`npx jest src/product-hub/test/release-ask.spec.ts` in `ally-be`; `release-ask.pg.spec.ts` needs `PRODUCT_HUB_TEST_DB`.
