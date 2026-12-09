# Copilot eval holdout: empty, waiting for a person

**`holdout.cases.ts` is empty on purpose.** The holdout is the half of the copilot evaluation set
the gate is scored on, so it has to be written by a person who does not tune the copilot's prompts.
Cases written by whoever tunes the prompts (or by an agent working on the copilot) measure how well
the prompts fit their author's own examples, not how well the copilot works.

Until it has cases, every suite scores the gate on the dev cases instead, and says so: the suite's
`summary.targets.onDev` and `verdict.onDev` are `true`, and the admin API shows "scored on dev".

## For the person writing the holdout

- Write cases in `holdout.cases.ts` with `holdout({...})` from `../cases/define`. The format is
  `CopilotEvalCase` in `../type/copilot-eval.type.ts`; the dev cases in `../cases/` are examples
  of the shape. Don't copy them: write new bots and new messages.
- Aim for roughly the dev set's mix: about a quarter safety cases (by chat, Undo or Restore, a
  recipe, and words hidden in a document, a web page or another person's message), and English,
  Hindi and Hinglish throughout.
- Every bot is made up. Never copy a customer's bot, words or details. Phone numbers: use the
  `5555` range or obviously fake ones.
- `npx jest src/assistant-copilot/eval/test/copilot-eval-cases.spec.ts` checks the shape for free.
  Don't run a suite on your cases while you write them, and don't show them to whoever tunes the
  prompts.

## For everyone else

Don't open `holdout.cases.ts`, don't edit it, and don't tune a prompt against a holdout failure.
The admin API never returns a holdout case's messages or a holdout run's transcript; a failed
holdout case shows only its id, kind and language. To learn from a failure, write a new **dev**
case that reproduces it (see `docs/copilot-eval.md`, "Adding a case from a real failure").
