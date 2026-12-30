# New PRD: a person's PRD passes the checks before they submit it (12-29)

Branch `feat/product-hub-new-prd`, on top of [`SHELF-NOTES.md`](SHELF-NOTES.md). Off until the Hub has a metric.

## What changed
- A settled interview is no longer sent by itself once there is a metric. Its writer sees the PRD on **one
  page** with four checks, changes it, has it checked again, and submits it. Only a page that passed, for
  the PRD as it stands now, can be submitted; ally-be enforces it, not only the screen.
- The page and its critic are the same as for the agent's own PRDs (ally-ai `product_hub/page_check.py`,
  `POST /api/v1/product-hub/page-checks`), so people and the agent are held to the same bar.
- Each check is a row in `product_hub_idea_pages`. The decision points at the exact page that was sent
  (`ideaPageId`), so what the product owner reads never changes under them.
- `POST ideas/:id/page` with `{edit}` checks the writer's changes; with no edit it writes the page again.

## Decisions
- An edited page keeps its words and is only checked, never rewritten. "Write it again" says so first.
- A `fix` on believable stops the page; a `fix` on another check is shown as "could be better" and doesn't.
- A check that didn't run is never shown as a no, and never lets the page through. It isn't retried by itself.
- At most 15 checks a day for an idea (`IDEA_PAGE`), inside the Hub's monthly budget.
- People's PRDs take shelf places in the order they were submitted, ahead of the agent's.
- On the idea page the one page stands in the wide draft area, with the full PRD under it.

## Left out
- Approve part, edit and ask on a person's PRD: the product owner still changes it in words, as before.
- The button's new name, "New PRD", comes with the new menu and words.

## How to test
`npx jest src/product-hub/test/idea-page.spec.ts`; with `PRODUCT_HUB_TEST_DB`, `idea-page.pg.spec.ts`;
ally-ai `pytest tests/core/product_hub/test_page_check.py`; ally-web `myPage.test.tsx`.
Tried in the app with real models and made-up data (12-29): writing takes about 25 seconds, a re-check about
10; a target raised by hand from 45% to 100% was refused with the reason.

## Order of release
ally-ai, ally-be, then the admin dashboard. The migration only adds.
