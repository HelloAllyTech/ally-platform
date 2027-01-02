# One budget for every agent (12-30)

Branch `feat/product-hub-one-budget`, on top of [`IS-IT-LIVE-NOTES.md`](IS-IT-LIVE-NOTES.md). The first piece of
making the Hub agent, the PM Agent and the Strategy Agent one. No migration and no new model call.

**Nothing changes until a total is set** in Settings › Agent, "All agents together, a month". It starts at 0: each
agent keeps its own limit, exactly as before.

## With a total
- `ally-be/src/llm-agent/service/agents-budget.service.ts` adds up the India-time month for all three: every
  `llm_usage` row under `product_hub*`, `pm_agent*` or `strategy_agent*` (evals left out), priced when read, plus what
  is billed outside it and what runs still going hold.
- The total **replaces** the Hub agent's own limit, and is an **upper limit over** the PM and Strategy agents' own.
- **At 80%**, background work stops: the PM Agent's runs and lessons, and the Strategy Agent's research, deep passes
  and drift checks (its own "degraded" level). The last fifth is kept for writing PRDs and reading the owner's answers.
- **At 100%**, no agent starts anything.
- A Hub run may take up to a twentieth of the total, a daily one a fifth of that (it was a quarter of the Hub's own).
  With metrics, a run that writes the plan may take the whole of it and one that works an idea out $6
  (`planRunCapUsd`, 01-01): the Analytics Agent's answers are most of both, and one cut short has no PRD.
- Settings shows where the month's money went, agent by agent, whether or not a total is set.

## Decisions
- **High, never low.** A Hub run is counted by the larger of its own figure and its recorded calls; a run still going
  counts its calls and its whole reserve; a model with no price counts at a high rate.
- The Hub's figure is wider than its old one: chats, interviews and dictation count too, so it reads higher.
- People's own chats and interviews count, but the total never stops them: their daily limits do that.

## Limits
- Two agents starting in the same second can each reserve what is left, so the month can end slightly over, by one
  run's cap at most.
- The PM Agent's and Strategy Agent's pages show only their own limit.

## Test
`one-budget.spec.ts` (Hub), `agents-budget.service.spec.ts` (`llm-agent`); `one-budget.pg.spec.ts` needs
`PRODUCT_HUB_TEST_DB`.
