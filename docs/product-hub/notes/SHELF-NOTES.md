# The shelf: one-page PRDs, each a bet on a metric (12-29)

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

The rest of this page is as first built; where it differs, the lines above win.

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
- **The critic** runs on another company's model than the drafter (`GENERATOR_CRITIC_MODELS`).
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
