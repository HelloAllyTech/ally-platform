# A sentence with no source gets one repair try (12-25)

The Hub agent dropped a whole write-up when one claim cited no signal. It now tries once to put the
claim right first. The rule is unchanged: no claim without a source reaches a product owner.

## The repair (`ally-ai/app/core/product_hub/generator/sourcing.py`)

Fixed steps in code; the models only do narrow jobs. Before the reviewer's checks, for each claim
with no source:

1. The decision model asks whether each signal states every fact in the sentence (0.6 or more).
   Evidence against, what Ally already has, and sizing totals are never offered. A match is cited.
2. If a strategy goal says it, it is our own direction, not evidence: it leaves the claims and the
   text may stay. The drafter is also told never to make a goal a claim.
3. Anything else is taken out: one drafter call rewrites the text without it, and the decision model
   then confirms that the new text no longer says it.

Then every check runs again in full. "Who has the problem" and "what hurts" must still have a
sourced claim. A failed call, an emptied answer or a sentence still there drops the write-up as
before. The step is recorded as `source:<theme>`.

Measured on synthetic sentences: 0 of 87 near-miss sentences matched their own source and 0 of 1032
matched another; 26 of 42 true ones were found. It misses rather than guesses, and a miss is removed.

## A saved plan keeps its mark when its card is drafted

A saved plan meets the evidence bar by itself (HP13), but the drafting run lost the mark, in ally-ai
and again in ally-be's gate, so a card resting on one plan could never be written up. ally-be now
sends `plan` with a candidate's signals, and both sides read it. The drafter and the reviewer also
read the same length of each source, and up to 4,000 characters of a plan (it was the short quote).

## The note's page says why

A refused write-up is a step on the note's page (`not_written`), with one of seven kinds
(`writeUpProblem` in `ally-be/src/product-hub/notes/note-journey.rules.ts`). The raw reason never
leaves ally-be. The page never promises another try, because the agent may not make one.
