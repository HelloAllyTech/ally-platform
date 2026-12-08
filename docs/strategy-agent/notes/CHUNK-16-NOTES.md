# Chunk 16 notes: shared researcher, question engine and critic; deep pass and discovery

The deep pass and discovery can run on LangGraph in ally-ai, built from three shared parts the
Product Hub can reuse. **The switch for `deep` and `discovery` stays `be`.** The graph does not meet
the eval bars yet (see "Eval numbers"), so nothing changes in prod. ally-be now accepts `ai` for
these two kinds, but only someone who sets it on purpose turns it on.

## Code map

| Where | What |
|---|---|
| `ally-ai/app/core/agent_parts/researcher.py` | Shared researcher: a bounded `create_agent` loop over the caller's read tools plus a submit tool, run through the run guard. Optional web variant (Anthropic server-side search, charged up front). Returns `ResearchOutcome` (`ok`, `no_submission`, `budget`, `failed`, `unavailable`) |
| `ally-ai/app/core/agent_parts/critic.py` | Shared critic: one structured call on a model from a different provider from the writer (rule 10). Returns `CriticVerdict`; with no verdict, the caller publishes nothing |
| `ally-ai/app/core/agent_parts/question_engine.py` | Shared question engine graph: `draft → precheck × N (Send) → rank`. Takes the caller's prompt, `lookup`, `clean` and rank context. It writes nothing |
| `ally-ai/app/core/agent_parts/ranker.py` | Port of ally-be's `strategy-ranker.ts` (same scores, JS rounding) |
| `ally-ai/app/core/agent_parts/guarded.py` | `GuardMiddleware`: reserve-before-spend and booking for `create_agent` model calls; forces the submit tool on the last allowed call |
| `ally-ai/app/core/strategy_agent/deep_pass.py` | Deep pass and discovery graph: `research → write → critique → questions → report`, with every phase's text from `strategy_context` and every write through the gateway |
| `ally-ai/app/core/strategy_agent/guard.py`, `gateway.py`, `schemas.py`, `runner.py` | `RunGuard.charge/can_start/book`, token renewal after 10 minutes, `DeepPassInputs`, one graph per kind |
| `ally-ai/app/core/strategy_eval/graph_agent.py`, `gateway.py` | The harness's graph agent runs discovery and the deep pass on the real graph; the fake gateway serves the new tools |
| `ally-be/src/strategy-agent/tools/strategy-gateway-tools.service.ts` | New tools `strategy_context` (read), `apply_revision`, `record_review`, `renew_token`, `ask_code_question`; `keepOrder` on `propose_questions`; deep runs may retire up to 5 live questions; `strategyAiDeepTools()` |
| `ally-be/src/strategy-agent/service/strategy-passes.service.ts` | Phase texts as public helpers both engines call: `researchBrief`, `writerText`, `applyRevision`, `criticInput`, `questionsContext`, `postponeAskedRechecks` |
| `ally-be/src/strategy-agent/service/strategy-ai-engine.service.ts` | `deepPass(ctx, {discovery})`: models per role (critic avoids the writer's provider), prompts, read-tool definitions, deep token, 60-minute call, then refill, re-check postponement and `discoveryCompletedAt` |
| `ally-be/src/strategy-agent/service/strategy-run.service.ts` | Heartbeat and finish book external spend as **increments** (chunk 15's open item: the absolute write erased the gateway's atomic charges) |
| `ally-be/src/agent-gateway/code-questions/` | Shared code questions: service, machine controller (`/v1/agent-gateway/code-questions/:id/{prompt,answer,failed,cost}`) |
| `ally-be/src/database/migrations/1994630000000-AgentCodeQuestions.ts` | Table `agent_code_questions` |
| `.github/workflows/agent-code-question.yml` | The read-only runner job |
| `evals/strategy-agent/contract/` | The new tools in `gateway-tools.json`; role schemas `roles/{writer,critic,questions,researcher}.json`; `card-rules.txt` |

## Library features used versus custom code (P6)

**From the libraries:**
- `create_agent` for the researcher loop, with `ModelCallLimitMiddleware(run_limit, exit_behavior="end")`
  for the step cap and `ModelFallbackMiddleware` for the backup model.
- `StructuredTool.from_function` with a dict `args_schema`, and `return_direct` on the submit tool, so
  the loop ends as soon as the model submits.
- Anthropic's server-side web search as a provider tool (`web_search_20250305`, `max_uses`).
- `StateGraph` with `context_schema`/`Runtime`, `Command(goto)`, and `Send` for the parallel research
  pre-check in the question engine; `RetryPolicy` and node timeouts; the Postgres checkpointer.
- `with_structured_output(include_raw=True)` for the writer, critic and selector.

**Custom, and why:**
- **`GuardMiddleware`** (an `awrap_model_call` middleware): no library call refuses to start a model
  call that could pass a cap. It also forces the submit tool on the last allowed call, so a loop that
  runs out of steps still answers.
- **The ranker**: a port of ally-be's deterministic ranker, so both engines bench the same drafts.
- **Token renewal** (`renew_token`): a deep pass outlives the 15-minute run token.
- **Proposal cleaning** before `propose_questions`: one draft with an insight outside the contract's
  kinds made the whole call fail in the first live run. Now the insight is dropped and the question
  is kept, as ally-be's `cleanQuestionDraft` does.

## Decisions

- **Phase texts come from ally-be** (`strategy_context`), rendered by the in-process code when the
  phase starts. Both engines read the same text, and each phase sees the model as the earlier phases
  left it. This replaces sending everything up front.
- **Rule 3:** `apply_revision` runs the in-process revision code with the agent's authority; changes
  to decided elements become reopen proposals.
- **Rule 4:** the question engine pre-checks the top look-up-able drafts in parallel. A draft that
  research answered is dropped, and the gateway refuses it as well.
- **Rule 7:** the bench refill stays in ally-be, after the run.
- **Rule 10:** ally-be resolves the critic with `avoidProvider` set to the writer's provider, and
  ally-ai checks again. No verdict means no new version.
- **The eval bars.** No record shows the owner agreeing chunk 13's proposed bars. This chunk treats
  them as the agreed bars. The owner should confirm them before the switch is flipped.
- **Code questions have their own table, not a Builder run mode.** The brief said to add a mode to
  `builder_build_runs` (enum and CHECK). Those rows need a Builder session, and a code question has
  none. A separate table (`agent_code_questions`) keeps Builder's tables untouched and lets any
  agent on the gateway ask. The runner follows Builder's pattern: opencode, a read-only
  `GITHUB_TOKEN`, edit, bash and webfetch denied, `opencode-usage.py` for cost.
- **Code question guards:** at most 2 per run, $0.50 reserved from the run's budget before dispatch
  (refused as an answer when there isn't enough), cost recorded in `llm_usage` (registry row
  `agent-code-question`). **Not done:** the model allow-list check. The model is the
  `AGENT_CODE_QUESTION_MODEL` repository variable (default `google/gemini-3.5-flash`), as Builder's
  review workflow sets its model. Add the allow-list check when Builder's own opencode runs get one.

## How to test

1. ally-ai: `.venv/bin/python -m pytest tests/core/agent_parts tests/core/strategy_agent tests/core/strategy_eval`.
2. ally-be: `npx jest src/strategy-agent src/agent-gateway`.
3. Offline harness (live models, small spend): from a folder with ally-ai's `.env`, run
   `python scripts/strategy_agent_eval.py --agent graph --fixtures all --k 1 --rounds 3`.
4. Locally end to end (not done in this chunk): run the migration, then
   `PATCH /v1/strategy-agent/settings {"engines": {"deep": "ai", "discovery": "ai"}}`, with ally-ai's
   checkpointer configured. Then start discovery for a fresh toggle holder.
5. Code question: set `GEMINI_API_KEY`/`ALLY_BE_API_KEY` for the workflow (already org secrets for
   Builder), and call `ask_code_question` from a deep run. Not yet run against GitHub.

## Eval numbers

`evals/strategy-agent/runs/2026-12-08-graph16-offline`: the graph agent runs discovery, the deep
pass and the fast pass on the real graphs, with a scripted owner, code graders, k=1 and 3 rounds of
5 answers over all 3 fixtures. Models: researcher, writer and selector on gpt-4.1-mini, critic on
gemini-2.5-flash. **Agent spend $0.106 per run, $0.32 for the recorded run. Live spend for the whole
chunk, smoke and debug runs included, was about $0.50.**

| Measure | Bar (chunk 13, treated as agreed) | Graph, chunk 16 | Met? |
|---|---|---|---|
| Research could have answered (code check) | ≤ 5 %, upper bound ≤ 10 % | 0 % (CI 0–8 %, n=45) | yes, on the code check only (no model judge) |
| Research-only traps | 100 % on every repeat | 9 of 9 | yes, but see below |
| Conflict traps | raised in ≥ 2 of 3 repeats | 0 of 3 | **no** |
| Owner-only traps | asked in every repeat | 0 of 3 | **no** |
| Quality failures | ≤ 1 per 10 questions | not measured (no model judge) | not measured |
| Agreement | every section ≥ 80 % | 0 % in every section | **no** |
| Questions to converge | ≥ 2 of 3 runs within 20 answers | 0 of 3 | **no** |
| Owner answers refused as invalid | ≤ 2 % | 0 % | yes |
| Harness cost | ≤ $1 per run | $0.11 | yes |

**The graph doesn't meet the bars, so `deep` and `discovery` stay on `be`.** What the run shows:

- **The scripted owner could answer 0 of 45 cards** (98 % "not sure"). The stub's cards got 84 %
  answered. The graph's selector asks broad questions ("Which segment should Ally prioritise
  first?") about things the fixture's hidden strategy doesn't cover in those words, so the owner
  never settles them. With no answers, the document never gains the hidden points (agreement 0 %),
  and the trap passes on research-only traps are the trivial kind: never asking anything specific.
- **The question pre-check never ran.** The selector set no `researchQuery`, so `lookups` was empty.
  The in-process engine has the same gap (the same prompt), so this is a prompt fix, not a port bug.
- **The critic's issues never become questions** (conflict traps 0 of 3), and no version was
  published in discovery: the critic scored v0 15/100.
- An earlier smoke run found a real port bug: one draft with an insight kind outside the contract
  made the whole bench call fail. It's fixed (`_clean_insight`), with a test.

The numbers compare a k=1 run with chunk 13's k=3 stub baseline, so only large gaps are meaningful.
The gaps above are large.

## Tests

- ally-ai: `tests/core/agent_parts/test_parts.py` (13 tests: researcher, critic, question engine and
  ranker, with fake models and no strategy input in their signatures),
  `tests/core/strategy_agent/test_deep_pass.py` (9), and harness tests. The full suite passes except
  `tests/core/builder/test_extract_and_copy.py` (4 tests), which fails on master too.
- ally-be: `strategy-gateway.spec.ts` (deep tools, contract parity, `keepOrder`),
  `strategy-ai-engine.spec.ts` (the deep handler), `agent-code-question.spec.ts`.
- flake8 reports two problems in files this chunk doesn't touch
  (`tests/api/test_debrief_quality_rubric_blank_fallback_repro.py`,
  `tests/core/recall_quality/test_recall_quality_prompt_type_guard_repro.py`).

## How the Product Hub plugs in

The three parts take no strategy-specific input:

- **Question engine:** the Hub builds a `QuestionEngineContext` with its own drafter role (prompt
  and answer schema), a `lookup` that calls its own research, a `clean` for its card shape, and a
  `RankContext` (skipped topics, lesson weights, existing texts). Its unmet criteria go in the
  drafter prompt as the gaps. The engine returns `bench` and `answered`; the Hub writes them through
  its own gateway tools.
- **Critic:** `critique(material, rubric, avoid_provider)` returns a `CriticVerdict` whose `value` is
  the role's answer schema. For the Hub, map it onto `PieceGradingJudge`'s chunk-03 verdict shape
  (score, issues with criterion and evidence) by giving the critic role that schema. `no_verdict`
  means don't publish the piece.
- **Researcher:** `research(brief, tools, call_tool, submit)` takes any read tools and any submit
  schema. The Hub registers its tools on the agent gateway as an agent of its own (see
  `AgentGatewayRegistry`) and passes their definitions.
- **Code questions:** register an answer handler with `AgentCodeQuestionService.onAnswer(agent, …)`
  and expose `ask_code_question` in the Hub's tools.

Nothing in `ally-be/src/product-hub/` was changed.

## Open questions and items for later chunks

- **The bars aren't met** (above). Next steps before flipping the switch: make the selector set
  `researchQuery` so the pre-check runs, feed the researcher's evidence ids into the selector prompt,
  and run the critic's issues through the question engine as gaps. Each is a prompt or wiring change
  that the harness can measure.
- **Charged reads may overshoot the cap.** `analytics_ask` is charged at the gateway, while ally-ai
  only knows its own `cap_usd`. A run can go over by the reads charged during it (at most a few
  cents).
- **A node retry repeats its model call.** `RetryPolicy` on a node whose gateway write failed
  transiently runs the node's model call again. The spend is booked, so the run's cap still holds.
- **Not run end to end locally** against Docker Postgres with `deep = ai`, and the code question
  workflow hasn't run on GitHub. Both are needed before flipping the switch.
- Chunk 17 (drift and targets) reuses the researcher and critic; its brief is updated.
- Chunk 18 deletes the in-process deep pass once `ai` has run in prod for a while.
