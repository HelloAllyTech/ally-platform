# Chunk 15 notes: runtime and the fast pass

The fast pass can run on LangGraph in ally-ai, behind a per-kind engine switch that is **off**
(`be`) by default. Nothing changes in prod until someone sets `engines.fast = 'ai'` in the Strategy
settings (`PATCH /v1/strategy-agent/settings`).

## Code map

| Where | What |
|---|---|
| `ally-be/src/agent-gateway/agent-gateway-call-store.service.ts` | Write calls made once: claim, replay or `call_in_progress` by (agent, runId, callId) [BL-0006] |
| `ally-be/src/agent-gateway/agent-gateway.service.ts`, `…controller.ts` | `x-agent-call-id` header; a write with a call id is claimed, stored when it answers ok or refused, released on failure |
| `ally-be/src/database/migrations/1994600000000-StrategyEngineSwitchAndGatewayCalls.ts` | `strategy_agent_settings.engines` (jsonb `{}`) and table `agent_gateway_calls` |
| `ally-be/src/strategy-agent/service/strategy-fast-pass-writes.ts` | `applyAnswerChanges`, `supersedeStale`, `benchDrafts`, shared by both engines |
| `ally-be/src/strategy-agent/tools/strategy-gateway-tools.service.ts` | Gateway writes `apply_answer_changes`, `supersede_questions`, `add_followups`, scoped to the batch in `run.checkpoint.aiFast` and refused for any run that isn't fast |
| `ally-be/src/strategy-agent/service/strategy-run.service.ts` | `registerAi`, routing by engine (fixed per run in `checkpoint.engine`), `StrategyRunInterrupted` |
| `ally-be/src/strategy-agent/service/strategy-ai-engine.service.ts` | The `ai` fast-pass handler: batch, token, one call to ally-ai, books spend, then `finishAnswers` |
| `ally-be/src/strategy-agent/service/strategy-passes.service.ts` | `interpreterInput` and `finishAnswers`, now public and used by both engines |
| `ally-ai/app/core/strategy_agent/` | `schemas.py` (contract), `gateway.py` (HTTP gateway client, result bound), `guard.py` (run guard), `fast_pass.py` (graph), `runner.py` (start, resume, read back) |
| `ally-ai/app/api/v1/endpoints/strategy_agent.py` | `POST /api/v1/strategy-agent/runs` |
| `ally-ai/app/core/strategy_eval/graph_agent.py` | The harness's `graph` agent: the real fast-pass graph against the fake gateway (discovery and deep pass are still the stub's) |
| `docs/strategy-agent/api.md` | The run contract ("ally-ai strategy runs") and `engines` |

## Graph

`interpret → apply → retire → publish → report` (`apply`, `retire` and `publish` are skipped when
the interpreter changed nothing). Thread id = run id. Write call ids are `{run}:apply`,
`:supersede`, `:followups` and `:publish`.

## Library features used (P6)

- `StateGraph` with `context_schema` (`Runtime[FastContext]`), `Command(goto)` routing.
- `add_node(retry_policy=GATEWAY_RETRY, timeout=…)` for transient gateway errors and node time limits.
- The Postgres checkpointer (`agent_runtime/checkpointer.py`), `durability="sync"`; a resumed run
  is `ainvoke(None, config)`, and finished nodes don't run again.
- `with_structured_output(schema, include_raw=True)` with `with_fallbacks` for the backup model.
- The Debrief circuit breaker (`debrief_graph/circuit.py`), imported unchanged.

**Custom code kept, and why:**
- **Reserve before spend** (`RunGuard`). No library call refuses to start a call that could pass
  a cap. This copies ally-be's `estimateCallMaxUsd`, so both engines stop at the same point.
- **One repair turn** on a malformed answer, to match the in-process engine's
  `structured()` (two attempts).
- **Bounding tool results** (12,000 characters, open item 2).

## Decisions

- **ally-be renders the interpreter input** and sends the text, so both engines read the same
  bytes. This is the contract-parity guarantee in place of a recorded-case test: both engines call
  the same `interpreterInput`.
- **Rule 3 parity:** the gateway applies changes with `owner` authority, and only for the answer
  ids ally-be stored on the run. The model can't name other answers.
- **Rule 7:** the bench refill stays in ally-be (`finishAnswers`).
- **The engine is fixed per run** (open item 3). A `be` run never gets a token, even if the
  switch flips mid-run.
- **Resume:** a transport failure or a 5xx leaves the run `running`. The reaper resumes it after
  `STALE_AFTER_MS` (up to `MAX_RESUMES`) on the same thread. Gateway replay covers any write that
  is repeated.
- **Heartbeat (open item 5):** the fast pass is a single synchronous call, so ally-be's own 30 s
  heartbeat keeps the run alive. `report_progress` isn't needed for it. The fast token has no reads
  and no charged tools, so the heartbeat's `externalSpentUsd` write can't conflict.
- **Spend:** `llm_usage` rows match the in-process ones (task `strategy_agent`, same `aiTaskId` and
  `promptCode`, plus `engine: 'ai'`). ally-be books `estimated_cost_usd` to the run ledger.
- **Eval spend label (open item 4):** `strategy_agent_eval_*` is excluded in
  `StrategyAgentBudgetService`. The `LlmTask` members and four registry rows have landed, plus
  `strategy-agent-interpreter-graph`.

## How to run it locally

1. ally-ai with `AGENT_RUNTIME__CHECKPOINT_DB_URL` set (see `ally-ai/env_sample`), and ally-be
   with `AI_API_URL` pointing at it and `PUBLIC_API_BASE_URL` reachable from ally-ai.
2. Run the migration, then `PATCH /v1/strategy-agent/settings` with `{ "engines": { "fast": "ai" } }`.
3. Answer a card in Roadmap → Strategy. The run's steps show `ai_fast_pass` with ally-ai's steps
   in its log.
4. Offline: from `ally-ai/`, `python scripts/strategy_agent_eval.py --agent graph`, or
   `pytest tests/core/strategy_agent`.

## Eval numbers

`evals/strategy-agent/runs/2026-12-08-graph-offline` used the graph agent, a scripted owner,
code graders, k=1 and 3 rounds over 3 fixtures, with a live interpreter (gpt-4.1-mini).
**Spend: $0.0126 per run, about $0.04 in all.**

| Section | Graph (n=6) | Stub baseline 12-07 (n=18) |
|---|---|---|
| challenge | 33% | 56% |
| aspiration | 67% | 50% |
| where_to_play | 83% | 83% |
| how_to_win | 33% | 39% |
| guiding_policy | 67% | 67% |
| non_goals | 100% | 83% |
| bets | 33% | 67% |
| capabilities | 50% | 33% |
| measures | 33% | 39% |

Every difference sits inside the overlapping 95% CIs, so this run can't say the graph is better
or worse. Research traps fail by construction: discovery and the deep pass are still the stub's
until chunk 16.

## Tests

- ally-ai: `tests/core/strategy_agent/test_fast_pass.py` (14 tests). The full suite has 4 failures
  in `tests/core/builder/test_extract_and_copy.py`. Those tests are about Builder copy and this
  chunk doesn't touch Builder, so they fail on master too.
- ally-be: `strategy-ai-engine.spec.ts` (routing, engine fixed per run, interrupt, settings,
  the handler's body, token, booking and failure modes), `agent-gateway-calls.spec.ts`, and the
  gateway write tests in `strategy-gateway.spec.ts`.
- **Pre-existing bug fixed:** the harness's fake gateway had no `code_knowledge` handler, which
  made 21 harness tests fail on master since chunk 14.

## Open questions and items for later chunks

- **Unconfirmed:** whether `AGENT_RUNTIME__CHECKPOINT_DB_URL` is set in prod ally-ai. Without it,
  `/strategy-agent/runs` answers 503, which ally-be treats as an interruption, and the run is
  abandoned after `MAX_RESUMES`. Check before flipping `fast` to `ai`.
- Cache-read prices aren't sent yet (`modelPrices` has none), so ally-ai prices cached tokens at
  the full input rate. That is a small overestimate.
- Runs longer than the 15-minute token (chunk 16's deep pass) need a token refresh, or ally-be
  calling per phase.
- No recorded-case contract test against a live database. Parity rests on the shared code paths.
  A local end-to-end run with `fast = ai` against Docker Postgres is still to be done before
  enabling.
