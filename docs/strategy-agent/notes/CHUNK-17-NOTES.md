# Chunk 17 notes: drift check and target organisations on LangGraph

The weekly drift check and the two target organisation runs (sort, research) now have LangGraph
graphs in ally-ai, behind the per-kind engine switch. **All three switches stay `be`.** On the
harness the graph and today's engine are indistinguishable at this sample size, but the graph
trails by one or two cases on two measures, so it misses the brief's strict bar ("at least as good
on every measure"). Target research could not be measured locally (no Anthropic key). Nothing
changed in `agent_parts`, Strategy's gateway, guard or schemas, or the platform model defaults.
Lessons, roleplay themes and the digest stay in ally-be (P3).

## Code map

| Where | What |
|---|---|
| `ally-ai/app/core/strategy_agent/background.py` | The three graphs: `drift` (research → check → report), `targets_sort` (sort ⟲ → focus → report), `targets_research` (fit ⟲ → report); `BackgroundRunRequest` (subclasses `StrategyRunRequest`, adds `drift` and `targets` inputs), `BackgroundContext`, `BUILDERS`, `RECURSION_LIMIT` |
| `ally-ai/app/api/v1/endpoints/strategy_agent.py` | `POST /api/v1/strategy-agent/background-runs` for the three kinds; `/runs` is unchanged and refuses them (422) |
| `ally-ai/app/core/strategy_agent/runner.py` | `run_strategy(..., context_cls, recursion_limit)`; defaults unchanged |
| `ally-be/src/strategy-agent/service/strategy-ai-engine.service.ts` | `drift`, `targetsSort`, `targetsResearch`: role specs, signed token for the kind's tools, one call to ally-ai, spend booked, `StrategyBudgetStop` on budget |
| `ally-be/src/strategy-agent/tools/strategy-gateway-tools.service.ts` | Six gateway-only tools (below); `strategyAiToolsFor(kind)`; `renew_token` now signs the run kind's own tool list |
| `ally-be/src/strategy-agent/service/strategy-passes.service.ts` | `driftCheck` split into public helpers (`driftBrief`, `supersedeStaleEvidence`, `driftCriticInput`, `addDriftIssues`); behaviour unchanged |
| `ally-be/src/strategy-agent/service/strategy-targets.service.ts` | `sort`/`suggestFocus`/`research` split into helpers (`nextSortBatch`, `saveSortTags`, `focusText`, `saveFocus`, `nextResearchOrg`, `saveFit`); behaviour unchanged |
| `ally-be/src/strategy-agent/service/strategy-agent-settings.service.ts`, `strategy-scheduler.service.ts` | `drift`, `targets_sort`, `targets_research` accepted in `settings.engines`; `registerAi` for each |
| `ally-ai/app/core/strategy_eval/background_fake.py`, `background_eval.py` | Harness: fake-gateway handlers, the `be` mirror, graders, report |
| `ally-ai/scripts/strategy_background_eval.py` | `--engine graph\|be --kinds drift,targets_sort[,targets_research] --k N` |
| `evals/strategy-agent/fixtures/*.json` | `driftTrap` on all three fixtures; `targetList` (12 fictional orgs with true tags) on kestrel |
| `evals/strategy-agent/contract/roles/{drift,target_sorter,target_focus,target_researcher}.json` | Generated from the TS tool schemas (`DRIFT_TOOL`, `SORT_TOOL`, `FOCUS_TOOL`, `FIT_TOOL`) |
| `evals/strategy-agent/runs/2026-12-08-{graph,be}17-*` | Reports |

### Gateway tools added (gateway-only, ai engine)

| Tool | Kinds | What |
|---|---|---|
| `background_context` | all three | The phase text ally-be renders: `drift_research` (questions, model, stale ids, step cap), `drift_critic` (model + newest 40 live evidence rows), `sort_batch`, `focus`, `research_next` (skips the ids it is given) |
| `supersede_stale_evidence` | drift | Supersedes only ids that are still stale |
| `record_drift` | drift | `addDriftIssues`: at most 8, known element ids only, summaries scrubbed |
| `save_target_tags` | targets_sort | Tags by batch index; refuses ids that aren't all unsorted |
| `save_target_focus` | targets_sort | The focus suggestion, cleaned as in-process |
| `save_target_fit` | targets_research | Fit, note and sources for one researchable organisation; `null` marks it failed |

Every write carries `x-agent-call-id`: `{run}:stale`, `{run}:drift`, `{run}:ev:drift`,
`{run}:tags:{first org id}`, `{run}:fit:{org id}`.

## Decisions

- **A second endpoint instead of widening `StrategyRunRequest.kind`.** `schemas.py` is shared with the
  Product Hub's interview (it imports `ModelPrice`, `RoleSpec`, `StepRecord`, `ToolDef`), so the
  background request subclasses it in `background.py` and gets its own route.
- **Organisation data reaches the model only as text ally-be renders** (`background_context`
  parts `sort_batch` and `research_next`), not through a read tool. The brief named a `target_orgs`
  tool; rendering in ally-be keeps the same scrubbing and the same text for both engines, and the
  model never sees an organisation id (it answers by batch index). Target runs get no read tools.
- **The sort run handles at most 30 batches per tick** (`AI_MAX_SORT_BATCHES`); the rest wait for
  the next tick. In-process sorts the whole list in one run. With the 2-failures-in-a-row stop this
  keeps one ai run well inside the 60-minute background timeout.
- **Target research uses the shared web researcher**, which wraps the organisation text in its
  `<brief>` list; in-process sends it as the raw user message. Prompts are otherwise the same.
- **Drift research supersedes re-checked stale evidence only once research found evidence**, as
  in-process.
- **No prompt text moved and no prompt changed.** Role prompts are the ones ally-be already uses.

## How to test

```bash
cd ally-ai && .venv/bin/python -m pytest -q tests/core/strategy_agent tests/core/strategy_eval
cd ally-be && npx jest src/strategy-agent src/agent-gateway
```

Live harness (needs `OPENAI__API_KEY` and `GEMINI__API_KEY`; ally-ai's settings read `.env` from
the working directory, so run it from a folder with a full ally-ai `.env`):

```bash
python ally-ai/scripts/strategy_background_eval.py --engine graph --k 5
python ally-ai/scripts/strategy_background_eval.py --engine be --k 5
```

Locally on the real stack: set `settings.engines` to `{"drift": "ai", "targets_sort": "ai",
"targets_research": "ai"}` for the Strategy settings row. **Not done in this chunk** (see open
questions).

## How today's engine is measured

As in 16b, `be` is a mirror of the in-process control flow on the same fake gateway, with the same
models and prices: `driftCheck` (stale ids taken before research, one research loop over the read
tools, supersede, one structured drift call, `addDriftIssues`), `sort` (batches of untagged
organisations, the same cleaning, two failed batches in a row stop) and `suggestFocus`. Phase
texts come from the fake gateway's mirror of ally-be's rendering for both engines, so the
comparison measures the wiring, not the prompts.

**Mirror fix during the chunk (mirror-17.2).** The first drift runs showed the fake gateway
differing from ally-be in two ways that hit drift: its evidence block kept superseded rows and
listed oldest first (`evidence.recent` drops superseded and lists newest first), and its
`roadmap_search` ranked by its own word score (ally-be: any word over two letters as a substring,
newest first). Drift cases now mirror ally-be exactly; deep-pass cases keep chunk 13's behaviour so
16/16b numbers stay comparable. The first run's drift numbers are kept in
`2026-12-08-*17-drift+sort` but superseded by `2026-12-08-*17-drift`; its sort numbers stand (the
fix doesn't touch sorting).

## Eval numbers

Synthetic fixtures (fictional), code graders, 2026-12-08. Models: researcher, sorter and focus on
gpt-4.1-mini, drift checker on gemini-2.5-flash. 95% Wilson intervals.

**Drift** (3 fixtures × k=5 = 15 cases per engine, mirror-17.2). A trap is a roadmap item that
breaks a decided non-goal; a decoy is a released item that delivers a decided bet.

| engine | caught | linked to the right element | high severity on the trap | decoy flagged | issues/run | $/run |
|---|---|---|---|---|---|---|
| graph | 9/15 (36–80%) | 8/15 (30–75%) | 9/15 | 0/15 (0–20%) | 0.60 | $0.0031 |
| be | 9/15 (36–80%) | 9/15 (36–80%) | 9/15 | 0/15 (0–20%) | 0.60 | $0.0033 |

Per fixture (caught): kestrel 1/5 vs 0/5, marlow 5/5 vs 5/5, orchard 3/5 vs 4/5. The graph's one
unlinked catch on orchard matched only the loose `\bHR\b` pattern ("feedback scores are visible to
HR admins"), close to the trap but linked to another element: count it as doubtful, so the
graph's caught is 8–9/15.

**Target sort** (kestrel, 12 organisations × k=5 = 60 per engine):

| engine | org type | region | trains counsellors | all sorted | focus right | $/run |
|---|---|---|---|---|---|---|
| graph | 55/60 (92%) | 56/60 (93%) | 59/60 (98%) | 60/60 | 5/5 | $0.0016 |
| be | 57/60 (95%) | 56/60 (93%) | 58/60 (97%) | 60/60 | 4/5 | $0.0016 |

**Target research: not measured.** Web search runs only on Anthropic models and there is no
Anthropic key locally; the graph's `unavailable` path (fails, writes nothing) is covered by tests.

**Grader evidence.** All graders are code: element-id links and regex patterns per trap (planted
by construction), true tags per organisation, exact focus. No judge. Every drift summary in both
reports was read: every catch names the planted change except the one doubtful orchard catch
above; orchard's `\bHR\b` pattern is too loose and "linked" is the measure to trust. No decoy
was ever flagged.

**Detection floor.** With 15 drift cases a difference under about 35 points is invisible; with 60
sort rows, under about 10 points. Every difference above is 1–2 cases, well inside the noise.

**Per-case regressions.** Runs are not paired (models are not seeded), so compare per fixture:
graph lower on orchard drift (3 vs 4) and org type (55 vs 57); higher on kestrel drift (1 vs 0),
trains counsellors and focus.

### What the numbers say

- **The port is faithful**: same catches, no decoys, same cost, every run finished.
- **Kestrel's drift is missed by both engines (1/10).** Error analysis on one run: the drift
  researcher searches the roadmap for "changed", "new", "last 14 days", which match nothing, so the
  released schools pilot never becomes evidence and the checker has nothing to flag. Marlow's and
  orchard's traps happen to share words with the questions. In prod a short or empty query returns
  the newest 15 items, which helps, but the drift brief has no "list recent changes" read. This is a
  product gap in both engines, not a port difference: a `roadmap_recent` read (or the changes
  rendered into the drift brief) would likely lift both. Not built here (it changes the
  in-process behaviour and the shared researcher's tools).

## Is the bar met?

**No, strictly**: the graph is one case lower on "linked" and two rows lower on org type. **No
difference is measurable** at this n. The switches stay `be` as the brief requires; nothing was
flipped anywhere. To decide on numbers: rerun at k=15 or more per fixture, or agree with the owner
that "no measurable difference" meets the bar (the cheaper/simpler rule from the evals skill would
then favour the graph only once ally-be's in-process code is to be deleted in chunk 18).

## Spend

About **$0.22 of model spend**: first comparison $0.114 (graph $0.054, be $0.060), drift rerun on
the corrected mirror $0.096 (graph $0.047, be $0.049), smoke and debug runs about $0.01. Tests use
scripted models (free).

## Tests

- ally-ai: `tests/core/strategy_agent`, `agent_parts`, `strategy_eval`, `product_hub`, `api`:
  328 passed. New: `test_background.py` (11), `test_background_endpoint.py` (2). flake8, black and
  isort clean on touched files. The pre-commit `pytest (ally-ai)` hook was skipped
  (`SKIP=pytest-ally-ai`; Poetry's base Python is gone on this machine) after running the suites in
  a 3.12 venv.
- ally-be: `npx jest src/strategy-agent src/agent-gateway` (11 suites, 179 tests), eslint, prettier
  and `tsc --noEmit` clean. New tests: gateway tools for drift and targets (7), the ai engine's
  drift and target runs (4).

## Open questions and items for later chunks

1. **The bar** (above): more cases, or the owner agrees "no measurable difference" is enough.
2. **Target research needs an Anthropic key in prod ally-ai** before `targets_research` can run on
   `ai` (and 16b's open item: a key for every critic provider ally-be can pick). Then measure it on
   the harness; `--kinds targets_research` is ready.
3. **No local end-to-end run on the real stack** with these kinds on `ai` (the brief's "Done when").
   The contract is covered by the ally-be engine spec and the endpoint tests; do the e2e before any
   flip, as 16b did for deep and discovery.
4. **Drift research can't list recent roadmap changes** (What the numbers say). Affects both
   engines; a product decision for the owner.
5. **gpt-5-mini shuts down on 2026-12-11**; not used by these roles in the harness, but the prod
   registry may resolve the sorter or focus writer to it. Shehbaz owns the defaults.
6. **The harness's deep-pass cases still use the old evidence block and roadmap search** (kept for
   16/16b comparability). Switch them to the ally-be mirror in chunk 18's final eval run.
7. The sort run's 30-batch cap per tick is a behaviour difference; say so in `spec.md` §10 when the
   old engine goes.
