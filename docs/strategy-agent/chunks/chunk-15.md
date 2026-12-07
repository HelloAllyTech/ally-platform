# Chunk 15: Runtime and the fast pass

**Read first:** `CONTEXT.md`; `port-langgraph.md`; the `langgraph-fundamentals`, `langgraph-persistence`
and `langchain-fundamentals` skills (load them before writing graph code); `docs/debrief-harness/CONTRACT.md`
§1 and §7c; `ally-ai/app/core/agent_runtime/checkpointer.py`; `ally-ai/app/core/debrief_graph/`
(`runner.py`, `budget.py`, `circuit.py`, `gateway.py`); `ally-be/src/strategy-agent/service/strategy-run.service.ts`
and the fast pass in `strategy-passes.service.ts`.

## Goal

The first run kind, the **fast pass** (read an answer, update the model, retire questions it made
pointless), runs on LangGraph in ally-ai, end to end, behind the engine switch.

## Build

1. **The engine switch** (ally-be): a per-run-kind setting in `strategy_agent_settings`, `be` or
   `ai`, defaulting to `be`, with a migration. `StrategyRunService` routes each claimed run by its
   kind. The scheduler, claims and run rows don't change.
2. **The run contract** (documented in `docs/strategy-agent/api.md`, Debrief style):
   - ally-be sends: run id and kind, the model snapshot it needs, settings, the prompt texts for the
     run's roles (resolved from the Skills Store as today), models per role and the backup, prices,
     the run's cap, the token, and the gateway URL;
   - ally-ai answers: `{ status: finished | budget_spent | failed, steps: [...], estimated_cost_usd, refusals, error }`.
     A failure still answers 200 with a reason.
3. **The ally-ai package**, under `app/core/strategy_agent/`, with an endpoint under `app/api/v1/endpoints/`:
   - **Run guard:** per-call budget inside the run's cap, the model order with the backup model and a
     circuit breaker (library fallbacks), `llm_usage` emitted per call under a `strategy_agent_*` label,
     and step records. Copy Debrief's pattern. Lift shared code into `agent_runtime` only if Debrief's
     tests stay green unchanged.
   - **The fast-pass graph:** `StateGraph` nodes for interpret → apply through gateway writes →
     retire superseded questions → report. Postgres checkpointer with thread id = run id, so a resumed
     run skips finished steps. `with_structured_output` for the interpreter; node timeouts; `RetryPolicy`
     for transient errors.
4. **Rule 7 holds:** the bench refill still happens in ally-be, in the answer's transaction. The fast
   pass only cleans up afterwards.
5. **Harness:** chunk 13's runner can drive the fast pass through the fake gateway.

## Not in this chunk

The deep pass, discovery, research and the question engine (chunk 16).

## Done when

- With `fast = ai` locally: answering a card updates the model and the document version, the same
  way the old engine does on the same input (a contract test with a recorded case), and a killed run
  resumes from its checkpoint without paying twice.
- The `llm_usage` rows and budget figures match the old engine's accounting on the same run.
- ally-ai tests and flake8, and ally-be tests, typecheck and lint pass.
- `notes/CHUNK-15-NOTES.md` <!-- docs-path-lint: planned --> lists the library features used and any custom code kept, with the
  reason (P6), plus how to run it locally.
