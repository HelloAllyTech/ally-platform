# Strategy Agent: build notes, chunk 19 (learn from every question)

The owner asked on 2026-12-07: the agent should not just ask questions. Every question is also a
chance for the owner to learn something, about AI, technology, product, Ally, Ally's users, UX,
best practices, principles or insights. Brief: `chunks/chunk-19.md`.

No strategy content is in this file or anywhere in the repo. Each card's insight is written by the
agent and lives only in the database, like the card itself.

## What shipped

- **Every card carries an insight.** The question designer drafts one with every card, and the
  interpreter with each follow-up: a kind, a one-sentence takeaway, two to four sentences of
  detail, an optional named concept, and evidence ids.
- **The card shows it** under "Worth knowing": the kind (AI, Technology, Product, UX, Strategy,
  Principle, Ally, Ally's users, Market), the takeaway, and "Tell me more" for the detail and its
  sources. One with no sources says "General knowledge, not drawn from Ally's own data."
- **Code keeps the insight honest** (see Decisions).
- **The port carries it:** the shared gateway contract has an optional `insight` on
  `propose_questions`, a harness test checks it, and chunk 16's brief has the rules.

## Code map

| Area | Where |
|---|---|
| Kinds, shape, limits | `StrategyInsightKind` in `ally-be/src/strategy-agent/enum/strategy-agent.enum.ts`; `StrategyInsight` in `type/strategy-agent.type.ts`; `STRATEGY_INSIGHT` and `STRATEGY_RUNTIME.QUESTIONS_MAX_TOKENS` in `constants/strategy-agent.constants.ts` |
| Draft schema, rules, cleaner | `engine/strategy-schemas.ts`: `insight` in the shared draft schema (so both `submit_questions` and the interpreter's `followUps` require it), `INSIGHT_RULES`, `SOURCED_INSIGHT_KINDS`, `cleanInsight`, called from `cleanQuestionDraft` |
| What was already taught | `StrategyFeedService.recentInsights`; `StrategyPassesService.taughtBlock` (sent to the interpreter and the question designer); `INSIGHT_RULES` joins `cardRules()` |
| Storage | `insight` on `entity/strategy-question.entity.ts`; migration `ally-be/src/database/migrations/1994570000000-AddInsightToStrategyQuestions.ts`; `addToBench` stores it |
| Prompts shipped with the deploy | Migration `ally-be/src/database/migrations/1994580000000-PublishStrategyInsightPrompts.ts`; listed in `OWNER_APPROVED` in `scripts/prompts/check-prompts.mjs` |
| API | `insightView` in `service/strategy-view.service.ts`; shape in `docs/strategy-agent/api.md` |
| Prompts | `ally-be/src/prompts/strategy_agent/questions.txt` (new section "Every card also teaches"), `interpreter.txt` (follow-ups); contract descriptions in `ally-be/src/prompt/contracts/prompt-contracts.ts`; the registry row's detail |
| Admin card | `pages/Roadmap/strategy/components/QuestionInsight.tsx`, used by `StrategyQuestionCard.tsx`; copy in `copy.ts`; types in `types/strategyAgent.ts` | <!-- docs-path-lint: ignore -->
| Port contract | `evals/strategy-agent/contract/gateway-tools.json` (`propose_questions` → `insight`) |
| Tests | `ally-be/src/strategy-agent/test/strategy-insights.spec.ts` (16); `pages/Roadmap/strategy/__tests__/QuestionInsight.test.tsx` (6); `ally-ai/tests/core/strategy_eval/test_harness.py::test_question_drafts_may_carry_an_insight_for_the_owner` | <!-- docs-path-lint: ignore -->

## Decisions

- **Named "insight", not "lesson".** The agent already has *lessons*: what it learns about how the
  owner likes to be asked (`strategy_agent_memory`, `lessonWeights`, `lessonAdjustment`). An insight
  is what the owner learns. The concept card says so.
- **Teach, never steer.** The spec already names anchoring as a risk (§16): options the agent
  writes can steer the owner. An insight is one more place that could happen, so the rules say it
  never favours an option, and when an idea leans one way it gives the other side too. This lives in
  the prompt; chunk 16's quality judge should check it (see Open questions).
- **Rule 5 in code.** An `ally`, `users` or `market` insight is a claim about Ally or the world, so
  it must cite evidence that exists in the ledger, or the cleaner drops it. The view drops one whose
  evidence can no longer be found, rather than show it without a source. Any other kind teaches a
  general idea and is labelled general knowledge on the card.
- **No made-up figures.** An insight that cites nothing may not contain a percentage. Models invent
  plausible statistics easily, and a percentage is the easiest kind to check in code.
- **A bad insight never costs a question.** The cleaner drops the insight and keeps the card. Good
  questions are still the measure of success (`CONTEXT.md`).
- **Insights don't change ranking.** The ranker never sees them (a test proves the score is
  identical with and without one). A card is asked because it is the right question, not because it
  teaches well.
- **Drafted with the card, not when it goes live.** Rule 7: refilling a slot never waits on a
  model. So the insight is written with the draft, for bench cards too, even though some bench
  cards are never shown.
- **Variety.** The drafter is sent the last 40 takeaways with their kinds (`<taught>`) and told not
  to repeat them and to vary the kinds. If that list can't be read, the pass goes on without it: it
  is context, and must never stop a fast pass from processing the owner's answers.
- **The takeaway shows; the detail waits.** The card stays quick to answer. The detail and its
  sources open on request (a disclosure button with `aria-expanded`).
- **The card's own number keys are untouched.** Keys 1–N still choose options while the insight's
  button has focus (tested).
- **More room for the question designer.** Thirty cards with insights would crowd the 12,000-token
  cap, so that call now gets 16,000 (`QUESTIONS_MAX_TOKENS`). The interpreter's 6,000 already fits
  two follow-ups.
- **Prompts and the Skills Store.** The draft schema is code and is sent with every call, and it
  requires `insight`, so drafts carry one as soon as this deploys. The cleaner accepts drafts with or
  without one, so the live text and the parser always agree. The defaults (`questions.txt`,
  `interpreter.txt`) got the fuller guidance and their contract descriptions changed with them.
- **The new prompt text ships with the deploy, by migration.** The owner asked for this on
  2026-12-07, instead of publishing the two prompts by hand. Migrations normally never write prompt
  text (`check-prompts.mjs` refuses them), so this one is an owner-approved exception listed in that
  script. To keep the store's guarantees, a prompt still serving its stored default gets the new
  text live, with the live version's model settings, and its stored default moves with it (so
  **Restore default** doesn't bring back the old text). A prompt edited in the Skills Store keeps
  its live text, and the new text arrives as a draft to compare and publish there. Both prompts
  have no variables and aren't pinned, eval-gated or translatable, so the store would accept the
  text as it is. On a fresh database there is nothing to do: sync creates both from the new
  defaults. A re-run does nothing, and `down` restores the version it replaced.

## Cost

From the repo's price table (`ally-be/src/analytics/constants/llm-pricing.constants.ts`), with the
question designer on its default `gpt-5-mini` ($2 per million output tokens): an insight is about
100–150 output tokens, so 30 a deep pass add about 3,000–4,500 tokens, under $0.01 a deep pass. The
`<taught>` list adds about 1,000 input tokens. The worst-case reservation for that call rises by
4,000 output tokens (under $0.01). These are estimates from prices, not measurements.

## How to test

```bash
cd ally-be
npx jest src/strategy-agent            # includes strategy-insights.spec.ts
npx tsc --noEmit -p tsconfig.json
npx eslint src/strategy-agent
cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Roadmap/strategy
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json
cd ../ally-ai
poetry run pytest tests/core/strategy_eval -v
```

Run in this session: 85 strategy-agent jest tests, 455 prompt, registry and migration-guard tests,
73 strategy-tab vitest tests and 42 harness tests passed; typecheck, eslint and prettier were clean
in both TypeScript apps, black and flake8 on the harness test. The migration was applied, reverted
and applied again on a scratch Postgres 16 (against a stand-in `strategy_questions` table, because
the agent's original migration also needs the Context Library's tables).

The prompt migration was run on a scratch Postgres 16 against stand-in `prompts` and
`prompts_versions` tables (13 checks): a fresh database is left alone; a prompt still serving its
default gets the new text live as the next version with the same model settings, the app's hash and
a moved stored default; a prompt edited in the store keeps its live text, gets the new text as a
draft, and someone else's draft stays as it was; a re-run adds nothing; `down` restores the
replaced version and default and removes the draft. `node scripts/prompts/check-prompts.mjs` passes,
as do the migration, prompt and registry guard suites (1,945 tests).

By hand, with the `strategy_agent` toggle on: press Refresh on Roadmap → Strategy. When the deep
pass finishes, each new card shows "Worth knowing" with a takeaway; "Tell me more" opens the detail
and its sources. Cards from before this change show no insight until the bench is rebuilt.

**After deploy:** read the ally-be migration log. For each prompt it says either "the chunk 19
text is live as vN", in which case there is nothing to do, or that the live text was edited in the
Skills Store and the new text is a draft. For a draft, open the prompt in the Skills Store,
**Compare with live**, merge in what is worth keeping, and publish. Until then the schema and the
card rules already ask for an insight; the new text adds the craft (what makes a good one).

## Not checked

- **The Context Library and the Product Manual:** neither MCP was configured in this session (no
  `ALLY_CONTEXT_LIBRARY_*` or `ALLY_PRODUCT_MANUAL_*` keys), so no Context Library codes are cited
  here and no manual proposal was filed. The labels ("Worth knowing", "Tell me more") and the
  takeaway-first disclosure should be checked against it before the tab goes Live. The tab is still
  Dark; its manual page is filed at switch-on (`spec.md` §13).
- **A live model run.** No model keys here, so the quality of real insights has not been seen.

## Open questions

1. **Did the owner learn something?** Two buttons on the insight ("I knew this", "Useful") would
   tell the agent the owner's level per topic and measure whether this works. Built on the lessons
   pipeline, it would change what is taught, never the strategy.
2. **A page of everything learned so far**, grouped by kind, from answered cards.
3. **Eval:** chunk 16's quality judge should flag an insight that steers the owner, and the report
   should count the share of cards that carry one.
4. **Bench cards from before this change** have no insight until the next deep pass rebuilds the
   bench. Refresh does it at once. Is that enough, or should the first deep pass after deploy be
   triggered on purpose?
