# Chunk 16: Question engine, research, deep pass and discovery

**Read first:** `CONTEXT.md` rules 4, 5 and 10; `spec.md` §6–§7; `port-langgraph.md` §3; the
`langgraph-fundamentals`, `langchain-fundamentals` and `deep-agents-orchestration` skills; the deep
pass, discovery and `generateQuestions` in `ally-be/src/strategy-agent/service/strategy-passes.service.ts`;
`service/strategy-research.service.ts`; `engine/strategy-ranker.ts`, `engine/strategy-formats.ts`
and `engine/strategy-schemas.ts`.

**Start only after the owner has agreed the eval bars (chunk 13).**

## What chunk 15 settled (read `notes/CHUNK-15-NOTES.md`)

- **Engine switch:** `strategy_agent_settings.engines`; add a kind to `STRATEGY_AI_ENGINE_KINDS`
  (`strategy-agent-settings.service.ts`) and `registerAi` its handler in the scheduler. The engine is
  fixed per run in `checkpoint.engine`.
- **Run contract:** `POST /api/v1/strategy-agent/runs` (`docs/strategy-agent/api.md`). Extend `kind`, `roles`
  and add a per-kind input block. ally-be renders inputs with the in-process code so both engines
  read the same text.
- **Runtime to reuse:** `ally-ai/app/core/strategy_agent/guard.py` (reserve-before-spend, backup model,
  circuit breaker, `llm_usage`), `gateway.py` (call ids, result bound), `runner.py` (resume, read back).
- **Writes:** pass `x-agent-call-id` on every gateway write; ally-be replays repeats.
- **Interrupts:** an ally-ai transport failure leaves the run `running`, and the reaper resumes the
  same thread.
- **Still open:**
  - The token lasts 15 minutes. A deep pass outlives it, so plan a refresh or per-phase calls.
  - `report_progress` must keep `heartbeatAt` fresh once ally-be no longer waits on one call.
  - Read tools that charge `externalSpentUsd` must not race the be heartbeat (open item 3 of chunk 15).
  - Confirm `AGENT_RUNTIME__CHECKPOINT_DB_URL` in prod.

## Goal

The deep pass and discovery run on LangGraph, built from **shared parts** the Product Hub will
reuse: the researcher, the question engine and the critic.

## Build

1. **Researcher (shared).** A LangChain `create_agent` loop with read-only gateway tools that must
   end with a structured evidence submission; a step cap and the run guard. A **web variant** uses
   Anthropic's server-side search through `langchain-anthropic`, and is skipped with a logged reason
   when no Anthropic key is configured, as today. Takes the brief and the allowed tools as inputs, so
   nothing in it is strategy-specific. Consider Deep Agents only if a plain agent can't do the job,
   and say why in the notes.
2. **Critic (shared).** A structured judge on a different provider from the writer, with the rubric
   passed in. If it can't run, it returns "no verdict", and the caller decides (here: publish nothing,
   rule 10).
3. **Question engine (shared subgraph).** Gaps in, a ranked bench out:
   - candidates from gaps (for the Strategy Agent: open issues, unknown elements, weak hypotheses,
     re-checks due, drift, comments, structure proposals);
   - **research pre-check** with `Send` across the top lookup-able candidates: answered becomes
     evidence, partly answered becomes a question built on the evidence, unanswerable stays;
   - selector scores (impact, owner-only, readiness, effort);
   - the **deterministic rank** and diversity pass, ported from `strategy-ranker.ts` as a pure
     function with the same tests;
   - formats validated against the format registry's schemas (the contract file from chunk 14);
   - **each draft carries an insight** (chunk 19): the drafter is given what recent cards already
     taught, and the gateway's `propose_questions` keeps ally-be's rules (an `ally`, `users` or
     `market` insight cites evidence that exists; one citing nothing has no percentages; a bad
     insight is dropped, never the question; insights never change the rank). The quality judge
     should also flag an insight that steers the owner towards an option.
4. **Code question run (P8).** For questions the quick code tools can't settle ("what breaks if we
   change Y?"):
   - a gateway tool, `ask_code_question`, starts a read-only opencode run on Builder's runner, built on
     the same machinery as Builder's design run (`BuilderRunMode.DESIGN`,
     `builder-pipeline.controller.ts`, `.github/workflows/builder-opencode.yml`), and returns a pending
     id straight away;
   - the run checks the repos out read-only and submits one answer with `file:line` citations, or
     "couldn't tell"; it writes no branch;
   - the answer lands as evidence on the caller's run, and the researcher's next pass picks it up; the
     caller never waits on it;
   - **the same guards as every agent:** today opencode runs bypass the Claude model guard. This run
     goes through the model allow-list, the run's budget and `llm_usage`, and is refused (as an answer)
     when the budget is spent;
   - a new run mode extends the enum **and** the `builder_build_runs.mode` CHECK in the same migration
     (the review mode once failed in prod when only the enum moved).
5. **Deep-pass graph:** research → write → critic → question engine → bench through the gateway →
   publish a version only with a critic verdict.
6. **Discovery graph:** the researchers read every source, the writer produces v0 with every element
   a hypothesis, then a deep pass builds the first bench.
7. **Evals:** run chunk 13's harness on the graph with the fake gateway, and record the numbers
   against the bars.

## Not in this chunk

Drift and target runs (chunk 17); deleting the old engine (chunk 18).

## Done when

- With `deep = ai` and `discovery = ai` locally, a fresh toggle holder gets v0 and 10 questions, and
  a deep pass after 5 answers rewrites, critiques and refills the bench.
- The harness meets every agreed bar on fixtures, and the report is committed.
- A code question on a fixture repo comes back with `file:line` citations, its spend shows in
  `llm_usage`, and it is refused once the run's budget is spent.
- The researcher, critic and question engine have their own tests with fake models and a fake
  gateway, and take no strategy-specific input in their signatures.
- `notes/CHUNK-16-NOTES.md` <!-- docs-path-lint: planned --> lists library features versus custom code, the eval numbers, and a
  section on how the Product Hub plugs criteria into the question engine.
- The switch is flipped for `deep` and `discovery` once the notes are reviewed.
