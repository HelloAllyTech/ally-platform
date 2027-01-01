# The shelf: one-page PRDs, each a bet on a metric (12-29)

## A doubt that means something (12-30, owner, fourth change that day)
All ten PRDs written the new way stood under Needs work, so the mark told the product owner nothing.
- **The critic has degrees** (ally-ai `one_page.py`, `DIRECT_CRITIC_ASK`): `better` is polish, kept with its words
  for whoever builds it; `fix` is what could make a product owner decide wrongly. Only a `fix` or a `no` earns
  the rewrite, stands under "Still open", and puts a PRD under Needs work. A person's own page is judged as before.
- **What its number counts** (`result_counts`): the work's own, the company metric in other words, or one that rises
  by itself (use of the new thing, a wider count, help with the test). The last two get the rewrite, then a doubt.
  Code refuses the plain case first (`counts_same`: a whole sentence of what a metric counts, said again).
- **A repeat only when nothing would be left to do** (`still_needed`). "Same root cause" alone let one broad PRD
  swallow others near it. Those dropped for it go back in line once (`recheckOld`).
- **A policy or a decision for the team** is dropped as no change to the product (`internal`), unless a person asked.
- **The critic reads the released work near a draft** (`released`), so a PRD says what is left.
- **A rewrite drops the old text's unanswered questions.** They were kept, so a PRD could never look ready.
- **Pages carry the rules they were written under** (`onePage.rules`, `ONE_PAGE_LIMITS.RULES`). Raising it sends
  every older agent PRD back in line, except one a person edited, to start again from its evidence. Release
  ally-ai before ally-be: a page is stamped by ally-be, whichever ally-ai wrote it.

## Better bets, fewer of them (12-30, owner, third change that day)
Reading the first full shelf showed one pattern behind most weak PRDs: each promised a rise in a company metric that
a handful of organisations or learners make up, so the target was invented, whatever the idea.
- **A PRD bets on the number its own work moves** (`bet.result`: what, from, to, unit, which way, its source). The
  company metric is named as what it should help, with no target. Today's number must stand in the source it
  cites (ally-ai `one_page.py` `result_fault`); with no such number the page says how we count it first.
  ally-be sends `directResult: true`; without it (an older ally-be, a person's own page) all is as before.
- **Its builder says whether it paid off** (`bet-result.rules.ts`): we record no values of these numbers.
- **The writer and the critic see what a metric is made of** (`metric-readings.service.ts` `madeOf`): how many
  organisations or learners, and how each stands. Counts and averages, no names.
- **The critic also answers three things** in the same call: was a person's note kept (else the rewrite fixes it, or
  it is said on the page), is it only a bug (dropped: Bug Hunter's), and does a PRD with the same root cause
  already wait or come earlier in the run (dropped). One a person asked for is never dropped for the last two; the page
  says it as a doubt. Dropping a bug does not file it in Bug Hunter.
- **No number to reach.** Ten (`SHELF.PLACES`) is the most that wait. The look for problems is once a day; the
  four-hourly one is gone.
- **Ready, then Needs work.** One the critic doubts, or with an open question, stands apart. PRDs with a bet
  need no question (`questionLimits.min` 0): only what would turn a yes into a no is asked.
- **Spread over the strategy** (`ranking.rules.ts` `spread`): each PRD on the same goal costs the next 10 points.
- **The language judge's figure was worded wrongly.** It counts turns where speech recognition misheard the
  learner, not the AI's own speech. Evidence kept from before reads right too (`asMeasured`).
- PRDs written the old way go back in line by themselves (`recheckOld`) and are written again from their
  evidence, not from the old text, except one a person edited, which stays.

## One session, one PRD (12-31, owner)
A PRD is no longer written in one go: each comes out of a session of its own, led by an orchestrator agent.
How it works, and how to judge it: [`PRD-SESSIONS-NOTES.md`](PRD-SESSIONS-NOTES.md). Where it differs from
the lines below, it wins: a PRD the evaluator does not find good enough is **not** shown.

## Ten a day, and doubts are shown (12-30, owner)
The first day in use showed nothing: the critic refused every PRD, and the day's 12 writings were gone.
- **At least ten wait** (`SHELF.PLACES`), all of them shown. **Write 5 more** (`POST shelf/more`, product
  owner only) raises the number for that day (`product_hub_settings.shelfPlaces`, `shelfPlacesOn`).
- **The critic advises, it does not block.** After the one rewrite a PRD it still doubts is shown, after the
  ones it believes, with the doubt on its card ("Weakest point", `critic.open`, `critic.doubted`). Only work
  Ally said it won't do, or already has, is dropped, as are pages that are missing parts.
  A person's own PRD must still pass before it is sent (`page_check.py`).
- Up to five are written in one run (`AT_ONCE`). `WRITES_PER_DAY` (60) counts PRDs, and is only a stop for a
  day when everything goes wrong. The monthly budget still holds.
- The agent looks for more problems when fewer than 20 are unwritten, once a day, and every four hours when
  fewer than ten are left.
- PRDs hidden earlier because of the critic's doubt go back in line by themselves (`recheckOld`).

The rest of this page is as first built; where it differs, the lines above win, the newest first.

Branch `feat/product-hub-new-loop`. Stage 1 of the owner's plan (kept privately, not here).

## What changed
- **Metrics** (`product_hub_metrics`, `product_hub_metric_values`): name, unit, which way is better, how it
  is measured, and every value with its day. Read by everyone in the Hub, changed by a product owner only.
- **The switch is the first metric.** With none, everything runs as before. With one or more:
  - at most three PRDs wait (`SHELF.PLACES`); people's own count and come first;
  - one PRD is written at a time, about 20 seconds after a decision or at the next tick, so the last
    answer always counts; at most 12 writings a day, inside the monthly budget;
  - the daily least/most and the queue limit no longer apply; the agent looks for more problems only when
    fewer than 8 are unwritten, once a day;
  - a draft without a one page that waited from before goes back through the checks
    (`ShelfStore.recheckOld`); its waiting decision becomes `withdrawn` with reason `recheck`. Nothing is deleted.
- **The one page** is written and criticised in ally-ai (`generator/one_page.py`) and checked again in code
  (`shelf/one-page.rules.ts`): a metric from the list, today's value from our own measurement, a target the
  right way, a date within a year, an objection with its answer, and a critic's word on each check.
  A draft that fails is dropped with the reason and never shown.
- **The critic** runs on another company's model than a drafter picked in Settings (`GENERATOR_CRITIC_MODELS`);
  beside the default writer it is the model the marks were measured with (01-01).
  It answers yes, fix or no. A no, or a bet it still doubts after the one rewrite, drops the draft. Anything
  else it still wants better is kept in `critic.open`, so the product owner decides knowing it. Tried on real
  models (12-29): with only yes and no it refused every good sample; its second reading judges its own points.
- **Six actions:** approve, approve part (`keep`), reject, send back (`POST owner-decisions/:id/send-back`),
  edit (`PATCH shelf/drafts/:id`), ask (`POST shelf/drafts/:id/talk`, model call `product-hub-shelf-answer`).
- Everyone in the Hub can read a PRD that has a one page; only a product owner decides.

## Decisions
- Sending back is not a rejection: the row is `withdrawn` with reason `sent_back`, so nothing learns "no".
- The metric is copied onto the page, so changing it later never rewrites an old bet.
- An edited page goes through the same code checks, but not the critic again: a person made the change.

## How to test
`npx jest src/product-hub`, and with `PRODUCT_HUB_TEST_DB` set to a migrated throwaway database,
`npx jest src/product-hub/test/shelf.pg.spec.ts`. ally-ai: `pytest tests -k product_hub`.

## Order of release
ally-ai first, then ally-be, then the admin dashboard. All three are additive, and nothing changes on
screen until a metric is added.
