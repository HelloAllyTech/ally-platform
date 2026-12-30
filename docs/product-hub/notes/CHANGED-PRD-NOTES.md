# A changed PRD goes back to the shelf (12-30)

Branch `feat/product-hub-changed-prd`, on top of [`RESULTS-NOTES.md`](RESULTS-NOTES.md). One additive migration
(`1996752000000`), no new model call.

## The rule
- Builders change the details of an approved PRD freely.
- When the **users, goal, metric or size** change, the product owner decides. The goal is the target and its date.
- The approved bet stands until the yes, and building does not stop.
- A product owner's own change counts at once.

## How it works
- **Asking:** a PRD's bet card has "Change the bet", for whoever may change that PRD on the Roadmap. A reason is
  required. The same rules as any one-page PRD hold (`shelf/page-changes.rules.ts`). Another metric starts from its
  own newest value and needs its own target.
- **Waiting:** one change at a time. A second one replaces the first, and it can be taken back.
- **The shelf:** a waiting change takes one of the three places, ahead of new PRDs, because someone is building it
  now. A new PRD it pushes off comes back when a place is free. Its card shows only what changes, old then new [FP-2748], the reason and who asked. It is decided there.
- **Yes:** the PRD's "How we'll know it worked" gets the new bet and keeps the rest; results are judged by it.
- **No:** the old bet stays. Either way whoever asked is told, with the comment.
- **Released or closed meanwhile:** the change leaves the shelf and can no longer be decided. A release is judged by
  the bet it was released with.
- **No way round it:** only a product owner edits the part of the PRD that holds an approved bet.

## Where the bet in force is read
`APPROVED_PAGE` in `outcomes/bet-result.store.ts`: the newest approved change, else the page the PRD was approved on.

## Not done
- The critic does not read a changed bet; the product owner does.
- The other sections of the PRD are not rewritten to match. The builder edits them.
- The Roadmap's own T-shirt size (S to XXL) is a planning detail and is not part of the bet.
- A proposal's page and "Decided" still show the PRD as it was first approved.

## Test
`npx jest src/product-hub/test/page-changes.spec.ts` in `ally-be`; `page-changes.pg.spec.ts` needs
`PRODUCT_HUB_TEST_DB`. `betChange.test.tsx` in the admin dashboard.
