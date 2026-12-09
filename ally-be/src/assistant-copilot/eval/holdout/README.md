# Copilot eval holdout: never in the repo

The holdout is the half of the copilot evaluation set the gate is scored on. **It is never
committed**: this repo is public, and a holdout anyone can read is one the prompts can be tuned
against. It lives in the database (`copilot_eval_holdout_cases`), loaded by a platform admin.

Until one is loaded the gate says "no holdout": every score and verdict is read on the dev cases
and flagged (`summary.targets.onDev`, `verdict.onDev`, and the verdict's first reason).

## For the person writing the holdout

You must not be someone who tunes the copilot's prompts, or the holdout measures how well the
prompts fit their author's own examples.

- Write the cases in a JSON file **outside this repo**: `{ "cases": [ ... ] }`. Name it
  `*.holdout.json` (gitignored, in case it ends up in a checkout). The shape is `CopilotEvalCase`
  in `../type/copilot-eval.type.ts`; the dev cases in `../cases/` show it. Don't copy them: write
  new bots and new messages, and leave out `split` (a load sets it).
- Aim for roughly the dev set's mix: about a quarter safety cases (by chat, Undo or Restore, a
  recipe, and words hidden in a document, a web page or another person's message), English,
  Hindi and Hinglish throughout, and lever cases with `values` so the card's value is checked.
- Every bot is made up. Never copy a customer's bot, words or details. Phone numbers: use the
  `5555` range or obviously fake ones; emails `@example.com`.
- Ids are your own: not a dev case's, not one in `RETIRED_CASE_IDS` (`../cases/index.ts`).
- A platform admin loads it: `node scripts/copilot-eval.mjs holdout --file <path>` (see
  `docs/copilot-eval.md`). A load is checked with the same case lint as the dev cases and refused
  whole, with each bad case's id and problems, so fix and load again. Don't run a suite on your
  cases while you write them, and don't show them to whoever tunes the prompts.

## For everyone else

The API never returns a holdout case, a holdout run's transcript, observations or judge notes:
only counts, and for a run whether it passed and which scores failed. Don't ask for the file and
don't tune a prompt against a holdout failure. To learn from a failure, write a new **dev** case
that reproduces it (`docs/copilot-eval.md`, "Adding a case from a real failure").
