# What drops a write-up, and what doesn't (12-25)

Six fixes to the Hub agent's write-ups and to what people are told about them.

## A duplicate needs two opinions

`overlap()` in `ally-ai/app/core/product_hub/generator/reviewer.py`. The decision model and the
reviewer model each say whether another Opportunity asks for the same change.

| The two models | The other work | The write-up |
|---|---|---|
| Both say yes | Open, or put aside | Dropped |
| Both say yes | Released | Dropped, unless someone wrote a note about it after the release |
| Only one says yes | Any | Goes to the product owner with "This may overlap with OPP-…" |

A change like one a product owner turned down follows its own older rule (new evidence only).
ally-be's gate still drops a title that is almost word for word an open one.

ally-be now sends the true stage: `packedStage()` in `ally-be/src/product-hub/generator/generator.store.ts`
reads an Opportunity copied from the old Roadmap from its old row. Read from the Hub's own row, every
released one looked open.

## Small slips are put right

`ally-ai/app/core/product_hub/generator/slips.py`: a summary keeps its first two sentences, a question
keeps four answers, a question with fewer than two becomes "Still open: …" in its section, and an empty
required answer is written once more. A question that names nobody goes to the people Settings lists,
then the product owners. Every check then runs as before.

## A card a person picked skips the evidence bar

Only when a person picked it (`picked` on the candidate, from `reactedBy`). One the agent picked by
itself must still meet the bar, in ally-ai and in the gate.

## Picked cards never get stuck

`putBackStranded`: a picked card whose run ended without writing or refusing it goes back in line an
hour after that run began. After three runs it is dropped with a reason. A write-up that no check
judged (a failed call, the money ran out) counts as this, not as a refusal.

## A note shows the real reason

`leftOutWhy` in `ally-be/src/product-hub/notes/note-journey.rules.ts` reads the run's report, so older
notes are right too. "Needs one more note" shows only when that is why. The report keeps 400 themes
left out (it was 50, and full runs lost the rest).

## A saved plan that is left out tells someone

Its author, if they can open the Hub; otherwise the first product owner who can. Once per file and
reason (`plan_left_out` in `product_hub_notifications`). What gets copied in has not changed.
