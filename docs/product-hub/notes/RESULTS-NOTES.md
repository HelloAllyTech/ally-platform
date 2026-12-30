# Whether each release paid off (12-30)

Branch `feat/product-hub-results`, on top of [`CALM-SCREENS-NOTES.md`](CALM-SCREENS-NOTES.md). No migration and no
new model call.

## How a result is worked out
- Every one-page PRD is a bet on a metric. "Mark released" starts its clock.
- It is read on the day the bet named, or four weeks after release when that is later.
- **Before** is the metric's newest value on or before the release day; else the value in the PRD.
  **After** is the first value on or after the day it is read. A later value never judges it again.
- What moved, against what the PRD promised: all of it is Paid off, a quarter or more is Partly, less is Didn't.
- **Can't tell** when nobody measured it within four weeks of that day, there was no value before, or the PRD
  named no number. It never counts as a win.
- Worked out on every read (`outcomes/bet-result.rules.ts`), so a corrected value corrects the result.
- It is before and after, so other things may have moved the metric. The page says so. We measure before the
  release on purpose [FP-2251]; a comparison group is better when there are enough people [FP-2606].

## The builder's report
- 12-30: a PRD that bets on the number its own work moves (`bet.result`) is judged by this report alone.
- The card "Did this solve the problem?" goes to the PRD's leader once the value is there, or two weeks late
  without one. It shows the bet and the numbers, and asks for a note.
- The report sits beside the numbers and never changes them.

## A/B tests
- The Hub holds no figures of the two groups, so the builder says who won: won, lost, or no clear winner.
- An approved test PRD says how it ends: a clear winner stays on by itself, otherwise the test and its code are
  removed. **The Hub does not switch anything itself**: its builder builds the test that way.

## Where it shows
- A PRD's page: the bet, before, after, goal, why, the report. The Roadmap: one tag on a released card or row.
- Decisions › PRDs: two numbers, approved and paid off, never blended into one.

## What the agent does with it
- The writer and the critic read the last 12 results (`pastBets`), for the agent's PRDs and people's own.
- The ranking reads what came of each accepted PRD beside it.

## Also fixed
- An answer waits 8 seconds so it can be undone. Closing, reloading or hiding the tab in that time lost it without a
  word. It is now sent at once (`useUndoableSend`).
- The bet's date reads "31 Mar 2027" in the PRD and on cards, not "2027-03-31".

## With no metric
PRDs approved without a bet keep the earlier question and figures.

## Not done
- Nothing measures a metric by itself: a product owner enters values in Settings.
- Nobody is nudged when code merged but the stage has not moved.

## Test
`npx jest src/product-hub/test/bet-result.spec.ts src/product-hub/test/outcomes.spec.ts` in `ally-be`;
`outcomes.pg.spec.ts` needs `PRODUCT_HUB_TEST_DB`.
