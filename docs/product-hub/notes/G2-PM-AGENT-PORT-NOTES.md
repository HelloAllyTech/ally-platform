# G2: the PM Agent port, in shadow

Chunk 13g, piece G2 (`docs/product-hub/chunks/chunk-13g.md`). The TypeScript PM Agent pipeline in
`ally-be/src/pm-agent/` is rebuilt as a LangGraph graph in ally-ai. The graph returns findings
and files nothing. It runs in shadow after each finished TypeScript run, on the same inputs, and
both outputs are stored with a comparison.

**State:** built, unit-tested, and run end to end locally. Not pushed, not released. The shadow is
off by default (`PM_AGENT_SHADOW_ENABLED`). The TypeScript agent, including its old-Roadmap
filing, is unchanged.

## Code map

### ally-ai: `app/core/product_pm_agent/` (new)

| File | What it is |
|---|---|
| `graph.py` | The run graph: `plan → (Send per lane) lane → gate → critic → requestion → rank → submit`. State reducers merge parallel lane writes. Compiled with `checkpointer=False` and never traced. |
| `lane.py` | One lane as a subgraph: `think → research → think …`, or `think → validate → (one repair) → END`. It enforces max passes, the per-pass tool cap, the submit-only last pass, the lane wall clock and the ledger. |
| `critic.py` | One critic call over the batch, through the critic's own prompt and a `submit_verdicts`-shaped tool built from the rubric and readiness ids ally-be sends. Fail-closed, and `missingKnowledge` spawns questions. |
| `ranker.py` | Line-for-line port of `pm-agent/gate/pm-ranker.ts`: base score, evidence strength, 60% category cap, 0.5 decay, question cap. |
| `ledger.py` | Line-for-line port of `pm-agent/util/run-ledger.ts`: reserve before spend, 20% critic share, per-lane cap. An unpriced model reserves infinity, so it never runs. |
| `llm.py` | Port of `PmAgentLlmService.step`. Each call reserves, calls Gemini, settles, and emits one `llm_usage` row (`product_hub_pm_agent_shadow`, with `aiTaskId`). On failure it retries once on the backup model. Gemini tool-schema sanitising lives here. |
| `schemas.py`, `context.py` | The request body ally-be posts, and the runtime context (request, LLM, gateway, deadline). |
| `runner.py` | `run_shadow` and `start_in_background`. A run that dies before `submit` reports `failed` through the gateway. |
| `app/api/v1/endpoints/product_pm_agent.py` | `POST /api/v1/product-pm-agent/shadow-runs`, which answers 202. |
| `scripts/pm_agent_shadow_compare.py` | The offline comparison judge (see Comparison). |
| `tests/core/product_pm_agent/test_shadow_graph.py` | 11 tests on a fake gateway and scripted models. |

### ally-be: `src/pm-agent/shadow/` (new) and the small changes around it

| File | What it is |
|---|---|
| `pm-agent-shadow.service.ts` | Trigger and store. A 10-minute cron runs only when `PM_AGENT_SHADOW_ENABLED=true` **and** someone holds `PRODUCT_HUB`. It picks the newest finished TS run (within 6 h) that ran a lane and has no shadow, claims it with `INSERT … ON CONFLICT ("tsRunId") DO NOTHING`, packs it, signs a gateway token and posts it to ally-ai. `finish()` stores the result once and computes the comparison. |
| `pm-agent-shadow-packer.service.ts` | Rebuilds what the TS run had: shared context, memory, lessons, exemplars, metric catalogue, lane briefs and critic text. It reuses the TS run's own exported functions, so the shadow gets the same prompt text. |
| `pm-agent-shadow-gateway.service.ts` | Registers the `pm_agent_shadow` agent on the shared agent gateway. Lane tools run the TS toolbox with an evidence sink into `pm_agent_shadow_evidence`. `pm_check_candidates` runs `checkCandidate`. `pm_gate_candidates` runs layers 1+2 and the question-suppression check. `submit_shadow_result` writes the row. |
| `pm-shadow-gate.ts` | Layers 1+2 built from the TS functions (`dedupeBatch`, `deterministicGate`, `dedupeGate`). The corpus leaves out the shadowed run's own cards and filings. |
| `pm-shadow-compare.ts` | The deterministic pairing: greedy, by the TS `similarity()` on title, headline and change, threshold 0.45. |
| `pm-agent-shadow.constants.ts` | Models, tool lists, limits, AI task ids. |
| `entity/pm-agent-shadow-run.entity.ts`, `entity/pm-agent-shadow-evidence.entity.ts`, migration `1995941200000-CreatePmAgentShadow.ts` | Two new tables (additive). See `DATA_SCHEMA.md`. |
| `lane/pm-lane-tools.service.ts`, `pipeline/pm-pipeline.types.ts` | The one change on the TS side: an optional `evidenceSink` on the tool context. If it is unset (always, for the TS agent), `record()` runs as before. A test pins this. |
| `config/config.service.ts` | `pmAgentShadowEnabled` (env `PM_AGENT_SHADOW_ENABLED`, default off). |
| `learn/enum/llm-task.enum.ts`, `llm/constants/ai-task-registry.constants.ts`, ally-ai `llm_usage/tasks.py` | Task `product_hub_pm_agent_shadow`, with rows `pm-agent-shadow-lane`, `pm-agent-shadow-critic` and `pm-agent-shadow-compare`. |
| `database/scripts/pm-agent-shadow-local.ts` | Local-only harness: N TS runs, each shadowed, then prints the comparisons. |
| `shadow/test/pm-agent-shadow.spec.ts` | 13 tests. |

## Step-by-step mapping from the TS pipeline

The TS pipeline is `pm-agent/pipeline/pm-run-pipeline.ts`, with `start()`, `execute()`, `revise()` and `gateAndPersist()`.

| # | TS step | Where it lives in the port | Same / different |
|---|---|---|---|
| 1 | `start()` RunGuard: enabled, one running, queue cap, monthly budget → `runCapUsd` | Not repeated. The shadow starts only after a TS run **completed**. Its cap is `min($5, TS reservedUsd)`. | Different by design: the shadow never decides whether a run happens. |
| 2 | `execute()` setup: outcome rows, memory, shared context, lessons, exemplars, queue occupancy | ally-be packer (`pack()`), using the same exported functions (`sharedContextBlock`, `memoryBlock`/`topMemory`, `lessonsBlock`/`topLessons`, `pickExemplars`/`exemplarBlock`, `metricCatalogBlock`) | Same text. It is read later (see Drift). |
| 3 | Lane selection (bandit) and degradation (`degrade`: lane count, candidates per lane, cheap model) | Input, not a decision: the lanes in the TS run's `lanes.lanes` log, and `candidatesPerLane` from its `degrade` | Same lanes. A cheap-model degrade is **not** mirrored: the shadow always uses its Gemini models. |
| 4 | Revisions lane first (`revise()`, one per pending feedback row) | Packed as extra lanes (`forced.revised_from_card_id`), read-only. Feedback rows are not claimed or marked. | Same prompts. No side effects. |
| 5 | Ledger: critic share held back, per-lane cap | `plan` node + `ledger.py` | Same arithmetic (ported line for line, unit-tested). |
| 6 | Lanes in parallel: `PmLaneRunner.run`. Bounded tool loop, max 10 passes, 6 tool calls per pass, last pass submit-only, nudge, one repair round | `Send` fan-out → `lane.py` subgraph. Tools go through the gateway into the **same** TS toolbox. Validation goes through `pm_check_candidates` (TS `checkCandidate`). | Same bounds and validator. Different model (Gemini). |
| 7 | Layer 1+2: `dedupeBatch` → `deterministicGate` → question suppression → `dedupeGate` | `gate` node → gateway `pm_gate_candidates` (the TS functions) | Same code. The corpus leaves out the shadowed run's own cards and filings, so the shadow is not deduped against the run it copies. |
| 8 | Top `CRITIC_MAX_CANDIDATES` by base score → `PmCritic.review` (fail-closed, readiness ids, `missingKnowledge`) | `gate` (top-N) → `critic` node, using the critic prompt and memory ally-be sends | Same rules. Gemini 2.5 Flash instead of the TS critic model. |
| 9 | Spawned questions: `checkCandidate`, then layer12 over `dedupeBatch(approved+spawned)` | `requestion` node, via the same two gateway tools | Same. |
| 10 | Ranker over the slots free **now** (`rankCandidates`, diversity, question cap) | `rank` node, `ranker.py`, over the slots free at the TS run's start (`queueCap − occupancy + TS run's own cards`) | Same ranker. Slot count can differ if decisions landed during the TS run. |
| 11 | `persistCard`, events, notices, old-Roadmap filing via the outbox | `submit` node → gateway `submit_shadow_result` → `pm_agent_shadow_runs` only | **Files nothing**: no card, outbox, Roadmap, Hub row or notice. |

## Rules held

- **Shadow does not change the TS agent.** It starts after the TS run finished, and it only reads.
  The one shared code change (`evidenceSink`) is a no-op when unset, and a spec pins that.
  `pm-run-pipeline.ts` is untouched. The existing PM Agent suites still pass.
- **Off by default.** Env `PM_AGENT_SHADOW_ENABLED`, plus the chunk rule: no tick while nobody
  holds `PRODUCT_HUB`.
- **Google models only:** lanes on `gemini-3-flash-preview`, critic and backup on
  `gemini-2.5-flash`, judge on `gemini-2.5-pro`. All three are priced in ally-be's pricing table.
  Each call has a registry row and writes `llm_usage` under task `product_hub_pm_agent_shadow`.
  It is deliberately not `pm_agent_shadow`: `PmAgentBudgetService` sums `pm_agent` and
  `pm_agent_%`, and shadow spend must never move the TS agent's budget.
- **No learner or patient data reaches a model.** The shadow uses exactly the TS lanes' tools,
  which are product, code and roadmap data. The judge reads only the findings text.
- **Additive migration only** (two new tables).

## Comparison

### How it is measured

- **Per shadow row, in ally-be (deterministic, free):** `comparison` pairs the two sets
  greedily by the TS `similarity()`. It records counts, matched / tsOnly / shadowOnly refs,
  cost for each engine, and the kind:category mix.
- **Offline, by meaning:** `ally-ai/scripts/pm_agent_shadow_compare.py`. Gemini 2.5 Pro at
  temperature 0 with structured output (`judge_version = gemini-2.5-pro / pm-shadow-compare-v1`)
  answers one question per TS card: which shadow finding makes the same point (same problem
  and same change), or none, with a quote. Code computes every rate: recall (TS cards the
  shadow also found), precision (shadow findings a TS card matches), and judge-vs-lexical
  agreement.
- **The judge is checked first, on planted pairs.** Each card is set against a group that
  holds a reworded copy of itself, which it must pair. It is also set against groups that hold
  only other findings of the same kind and category, or unrelated ones; those must stay unpaired.
  Near-duplicates (word overlap ≥ 0.25) are kept out of the negatives.

### Results: local, 2026-12-16

Source: local `ally_local`, seed-like data (12 roadmap opportunities, no GitHub token, so the
GitHub tools fail for both engines). This is **untrusted for any quality number**. It shows the
plumbing works and points at where the engines differ. It does not measure parity.

There were 13 paired runs. The first 6 ran before the two port bugs below were fixed. Run 7
had the second fix only. Runs 8–13 had both.

| | TS | Shadow |
|---|---|---|
| Runs | 13 | 13 (all `finished`, none failed) |
| Lane candidates (after validation) | 32 | 42 |
| Reviewed by the critic | 29 | 41 |
| Passed the critic | **1** (1 run) | **23** (8 runs) |
| Findings ranked | 1 | 23 (17 recommendations, 6 questions) |
| Spend, all 13 runs | $0.54 ($0.041/run) | $4.66 ($0.36/run) |
| Spend, runs 7–13 | $0.037/run | $0.41/run (**≈11×**) |
| Per lane, runs 7–13 (28 lanes each): passes / tool calls / cost / candidates | 3.3 / 6.2 / $0.008 / 16 | 8.9 / 14.2 / $0.100 / 31 |

**Grader evidence (planted pairs, n = 40):** catch rate 20/20 (100%), false-flag rate 1/20,
κ = 0.95. I read the one false flag. "Deprecate the Studio v1 worker in favour of the v2 worker?"
was paired with "Should we unify all roleplay sessions on the v2 worker architecture?" Those
really are the same point; it was my construction that called them different. After reading,
that is 0 real false flags. The positives are reworded copies, which is an easy case. Catch rate
on hard paraphrases is not measured.

**Product number:** recall of TS cards is 0/1. There was only one TS card in 13 runs, so no
interval means anything (Wilson 95% CI 0–79%). Precision is 0/23 (Wilson 0–14%, 8 runs): no
shadow finding matches a TS card, and that is mostly because there are almost no TS cards to
match. The deterministic and judge pairings agree on every card (one card, both none).

**Detection floor:** with 13 runs, a single rate carries about ±27 points, and a paired
difference needs about 43 points to be seen. Detecting a 10-point difference needs about 236
paired cases. **No parity claim is made, and none could be made from local runs.**

**Regressions found and fixed in the port** (both were bugs in the port, not in TS behaviour):

1. **`infra_cost` failed before its first pass in every shadow.** One of its tools has an
   integer enum (`days: 7 | 30`), and Gemini's schema accepts string enums only.
   `gemini_schema` now writes non-string enums into the description, and ally-be still
   validates. Every lane tool (16, across all 6 lanes) was converted against the Gemini
   declaration builder offline, and all pass. After the fix, `infra_cost` ran `ok` in 6 of 6
   runs.
2. **Analytics candidates were all discarded** (`metricRef.params: must be an object`,
   `recommendation object is missing`). The sanitiser turns free-form objects into JSON
   strings for Gemini, but nothing parsed them back. `restore_args` now does, before
   validation. After the fix, analytics ran `ok` in 7 of 7 runs.

Both fixes have unit tests. The lane log now carries the model error when a lane fails, which
is how the first bug was found.

**What the local runs say about parity (directional only):**

- **The critics disagree most.** The prompt text, candidate rendering and fail-closed rules
  are the same (the ported `review()` builds the TS message word for word). The TS critic
  (gpt-5.4-mini) failed 28 of 29, mostly on `grounded` and `roadmap_not_ready: strategic_fit`.
  The shadow critic (Gemini 2.5 Flash, default thinking) passed 23 of 41 at about $0.006 a
  call. It also rejected some questions as "not a recommendation card", which the rubric does
  not say. On this evidence the shadow critic is more lenient and less careful. Before any G6
  decision, re-test the critic model alone: Gemini 2.5 Pro, or Gemini 3 Flash with high
  thinking.
- **Shadow lanes research much longer.** They take 2.7× the passes and 2.3× the tool calls,
  produce 1.9× the candidates, and cost about 12× per lane. Gemini 3 Flash keeps calling
  tools until close to the pass cap. Each run stays under the TS run's cap, but in prod a
  shadow would cost about 10× the TS run until this is tuned.
- **The shadow repeats itself across runs** (for example, the v1/v2 worker question appeared
  in several runs). That is expected: it files nothing, so its own past findings are never in
  its dedupe corpus. It is not a fault, but it inflates its finding count against TS.

## How to test

Unit tests, one process at a time:

```bash
cd ally-ai && .venv/bin/python -m pytest -o asyncio_mode=auto tests/core/product_pm_agent
cd ally-be && npx jest src/pm-agent
```

`tests/pytest.ini` uses a `[tool:pytest]` header that pytest does not apply, so asyncio mode
has to be passed on the command line.

End to end, locally. This spends real model money: about $0.05–0.10 per TS run (OpenAI) and
$0.2–0.4 per shadow (Gemini).

1. Start Postgres (:5477), Redis and LocalStack. Apply the migration: `npm run build`, then
   `npm run migration:run` with `DB_HOST=localhost DB_PORT=5477`, or let the app run it on boot.
2. Run ally-ai with only the shadow route if Weaviate is not up. A three-line FastAPI app that
   includes `app.api.v1.endpoints.product_pm_agent.router` at `/api/v1/product-pm-agent` is
   enough. Serve it on, for example, :3011.
3. Build ally-be (`npx nest build`). The entity and migration globs read `dist/`, so ts-node
   does not work for this script. Then run:

   ```bash
   DB_HOST=localhost DB_PORT=5477 REDIS_HOST=localhost AWS_ENDPOINT_URL=http://localhost:4566 \
   PORT=8011 AI_SERVICE_API_URL=http://127.0.0.1:3011 PM_AGENT_SHADOW_ENABLED=true \
   NODE_OPTIONS=--max-old-space-size=8192 \
   node dist/database/scripts/pm-agent-shadow-local.js --runs 5 --queue-cap 10
   ```

   The script turns the PM Agent on in the local settings row for the duration, and puts
   `enabled` and `queueCap` back afterwards. It calls `shadow.start()` directly, so the
   `PRODUCT_HUB` gate (cron only) does not apply.
4. Export the finished rows and judge them:

   ```bash
   psql -h localhost -p 5477 -U postgres -d ally_local -Atc "select row_to_json(r) from (select id, \"tsRunId\", status, \"tsSpentUsd\", \"shadowSpentUsd\", \"tsFindings\", \"shadowFindings\", comparison from pm_agent_shadow_runs where status='finished') r" > rows.jsonl
   cd ally-ai && .venv/bin/python scripts/pm_agent_shadow_compare.py rows.jsonl --out out/pm_shadow
   S=~/projects/Ally/.claude/skills/evals/scripts/eval_stats.py
   python3 $S agreement out/pm_shadow/planted_judge.jsonl out/pm_shadow/planted_ref.jsonl --positive same
   python3 $S ci out/pm_shadow/recall.jsonl --cluster-key cluster
   python3 $S ci out/pm_shadow/precision.jsonl --cluster-key cluster
   python3 $S agreement out/pm_shadow/lexical.jsonl out/pm_shadow/lexical_vs_judge.jsonl --positive same
   ```

In prod, after G2 is released with the flag on, the same export runs read-only (see the prod DB
read recipe). That is where the comparison means something.

## Open questions

1. **Where should parity be measured?** Locally, the data is seed-like and the GitHub tools fail
   with no token, so local runs say the plumbing works and not much more. The real comparison
   needs `PM_AGENT_SHADOW_ENABLED=true` in prod for a few weeks. With one TS run a day, that is
   about 7 paired runs and 15–25 TS cards a week. Who turns it on, and when? Turning it on is a
   release plus an env change, so it is not done here.
2. **The setting is an env flag, not a Settings row.** The brief says "behind a setting that is
   off by default". An env flag is the smallest change that never touches the TS settings
   table. If a Settings › PM Agent switch is wanted, it belongs with G3's Settings › Hub agent
   work.
3. **Drift between the TS run and the pack.** Memory, decisions and lessons can change in the
   minutes between the TS run's end and the pack. `search_roadmap` results can show the TS
   run's newly filed opportunities, because only the gate corpus and the digest exclude them;
   the tools do not. Both effects are small and run in the same direction: the shadow can see
   slightly more.
4. **The cheap-model degrade is not mirrored.** When the TS run degrades to its cheap model, the
   shadow still runs its Gemini models. If that happens often in prod, G6 needs its own
   decision on degradation.
5. **The fence is identity.** The shadow's gateway agent has no per-tenant fence, same as the
   TS lanes, which read product-wide data. If G3 adds tenant-scoped read tools, revisit this.
6. **G3's "PM Agent findings" read tool** can read `pm_agent_shadow_runs.shadowFindings` once G6
   retires the TS agent. Until then it should read the TS cards, which are what the owner acts
   on.
7. **Judge family.** The product rule is Google models only, so the judge (Gemini 2.5 Pro) shares
   a family with the shadow (Gemini Flash) and may favour its phrasing. Planted pairs measure
   what the judge catches, not that bias. A periodic owner read of 20 mismatches would cover it.
