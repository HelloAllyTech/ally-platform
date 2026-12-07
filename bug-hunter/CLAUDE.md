# bug-hunter — start here

This package is Bug Hunter v2: a LangGraph agent that finds and fixes bugs in the five
apps of `ally-platform`. It lives beside the apps and is **not** one of them: it has no
service, no deploy, and must not depend on the app it is fixing.

**Before any work here, read `docs/bug-hunter/CONTEXT.md` (the non-negotiable rules and
how to work), then `docs/bug-hunter/spec.md`, then the current chunk brief named at the
top of `CONTEXT.md`.** Work only on the current chunk.

## Run

```bash
cd bug-hunter
poetry env use "$(uv python find 3.12)"   # once
make install && make lint && make test
poetry run bug-hunter config check
make test-docker                          # real sandbox, one test file per app (needs Docker)
make test-slow                            # repo map of the five real apps; writes runs/cache/map-stats.json
poetry run bug-hunter map build --contracts   # refresh the repo map + cross-app hints at HEAD
poetry run bug-hunter cache size          # what the bug hunter keeps on this machine
poetry run bug-hunter cache clean         # prune kept artefacts by age (30 d) and size (500 MB)
poetry run bug-hunter runs clean          # sweep what a crashed run left behind
make eval CASES=<id>                      # one golden case against the baseline agent (Docker)
make eval-oracle CASES=<id>               # prove one case: oracle fails before, passes after the real fix
make ally-db-setup                        # bughunter role + schema in the local ally-be Postgres (:5477), then migrate
make db-up                                # legacy standalone pgvector Postgres (compose.yaml, :5433), experiments only
poetry run bug-hunter run --app ally-be --issue-text "…"   # one signal through graph v1 (issue mode)
poetry run bug-hunter run --commit <sha>                   # sweep mode: review one commit's diff
poetry run bug-hunter replay <run_id> [--resume]           # list checkpoints / continue a killed run
poetry run bug-hunter resume <run_id> --approve|--reject --reason "…"   # answer a paused human_approval
poetry run bug-hunter db migrate          # approvals table in the bughunter database
poetry run bug-hunter mode [off|manual|autonomous]   # chunk 10: show or set the mode (also on the dashboard)
poetry run bug-hunter worker [--once]     # run queued bugs by mode; each run is paid (~$0.50-0.80), 10/day + $15/day caps
poetry run bug-hunter run … --push        # real push + draft PR: only with pr.output_mode: pr (default suggested_fix refuses; CONTEXT.md rule 8)
make eval AGENT=graph CASES=<id>          # the real graph on one golden case (costs money)
poetry run bug-hunter verdict <run_id> --diagnosis correct|wrong|not_a_bug --fix worked|needed_edits|wrong|none --reason "…"   # human verdict -> memory
poetry run bug-hunter feedback            # apply unapplied verdicts to memory
poetry run bug-hunter judge [--limit 3] [--dry-run]   # AI verdict reviewer on Needs you (paid, ~$0.25/report; runs on the 15-min poll)
poetry run bug-hunter memory list|show|approve|delete   # inspect memory; conventions are used only after approve
poetry run bug-hunter eval memory-check   # chunk 07 mechanics: two passes with simulated verdicts (paid; ask first)
poetry run bug-hunter spend show          # today's model spend (runs/spend.json) against the $15/day cap
poetry run bug-hunter spend add 2.40 --source github --note "run 123 issue"   # record a GitHub run's cost
poetry run bug-hunter spend check --expected 6   # exit 1 if a ~$6 run would pass today's cap
```

Spend rules (user, 2026-11-09): show the proposal before changing any prompt; ask before every
GitHub eval dispatch and every local run of more than one case, with the expected cost; the
harness and `run` refuse to start once today's ledger passes $15 unless `--override-spend-cap`
(explicit go-ahead only).

Keys: `bug-hunter/.env` locally (`OPENAI_API_KEY`, `GOOGLE_API_KEY`, `LANGSMITH_API_KEY`,
plus `LANGSMITH_WORKSPACE_ID` because the LangSmith key is organisation-scoped; loaded by
the CLI, never printed), repository secrets in CI.

Full eval runs (all cases: oracle check + baseline) go through the manual workflow
`.github/workflows/bug-hunter-evals.yml` (Actions → "Bug Hunter v2 evals" → Run
workflow, optional case filter); it uploads the report and `oracle-status.json` as
artifacts. Locally, run single cases only: each pre-cutover case installs its own
dependency volume and the harness stops below 5 GB free.

Python 3.12, Poetry, pytest + pytest-asyncio, Black (88), isort, flake8, matching
`ally-ai` and `ally-ai-learn`. `make lint` and `make test` must pass before anything is
called done. Unit tests never hit the network or a real model.

## Where things are

| Path | What |
|---|---|
| `config/apps.yaml` | The five apps: path, test/lint/typecheck commands (copied from the root `CLAUDE.md` "Verified commands"), test dirs, risk paths |
| `config/models.yaml` | Model per role; `BUGHUNTER_MODEL_<ROLE>=provider:model` overrides |
| `config/limits.yaml` | Attempts, daily caps, budgets, sandbox limits |
| `src/bug_hunter/config.py` | Loads + validates the YAML; `ConfigError` with file and field |
| `src/bug_hunter/models.py` | `get_model(role)`, `get_embeddings()`; the only module that touches provider SDKs |
| `src/bug_hunter/cli.py` | Typer CLI; `bug-hunter config check` |
| `src/bug_hunter/safety/paths.py` | Deny paths, lockfiles, app-scoped writes, risk paths; every tool resolves through it |
| `src/bug_hunter/safety/phi.py` | PHI/secret scrubber: `scrub` (data) and `scrub_code` (source); field lists at the top |
| `src/bug_hunter/tools/fs.py` | `Workspace`: list_dir, glob, grep, read_file, edit_file, write_test_file |
| `src/bug_hunter/tools/git.py` | `Git`: worktrees, diff/log/blame, branch, commit; `push` only for open_pr |
| `src/bug_hunter/tools/sandbox.py` | `Sandbox`: per-app Docker image, dependency volumes, offline command runs |
| `src/bug_hunter/tools/runner.py` | `Runner`: run_tests/run_lint/run_typecheck from apps.yaml, parsed results |
| `src/bug_hunter/tools/lc.py` | The above as LangChain `StructuredTool`s: `read_tools`, `write_tools`, `runner_tools` |
| `sandbox/*.Dockerfile` | Test images per app, versions mirroring `.github/workflows/test-*.yml` |
| `src/bug_hunter/graph/state.py` | `BugState` + sub-models (spec §4), `Budget` per node |
| `src/bug_hunter/graph/build.py` | `build_graph(deps, checkpointer)`, `run_graph`; `deps.py` holds tools/models/context per run |
| `src/bug_hunter/graph/nodes/` | intake, triage, investigate, reproduce (+ passing-test bounce), risk_precheck, fix (guarded tool loop), verify (code, baseline), review (Gemini, blind), risk_gate (re-checks the final diff), suggest_fix (default `pr.output_mode: suggested_fix`: report with root cause, failing test, patch, reviewer notes; no PR), open_pr (dry-run default) + human_approval (interrupt) only in `pr` mode, escalate, report |
| `src/bug_hunter/graph/{github,approvals,risk,output,baseline,verify}.py` | Dry-run/unavailable GitHub client, approvals store (+ `migrations/0001_approvals.sql`), risk rules, PR/issue bodies, baseline cache, verification helpers |
| `src/bug_hunter/graph/loop.py` | ReAct tool loop as a subgraph with finish tools; resumable mid-loop |
| `src/bug_hunter/graph/routing.py` | Conditional edges, pure functions of the state |
| `src/bug_hunter/graph/budget.py` | Token/cost accounting (prices in `models.yaml`) and the per-run caps |
| `src/bug_hunter/graph/failure.py` | Setup vs genuine test failure, per framework |
| `src/bug_hunter/graph/checkpointer.py` | `PostgresSaver` (schema `bughunter`), `InMemorySaver` only on request |
| `src/bug_hunter/graph/prompts.py` + `prompts/*.vN.md` | Versioned prompts; active version in `models.yaml` (triage.v3 = v1 text, investigate.v2, reproduce.v2); never change without a shown proposal |
| `src/bug_hunter/spend.py` | Daily model-spend ledger `runs/spend.json`; `bug-hunter spend show/add/check`; $15/day refusal |
| `src/bug_hunter/runs.py` | `Run` lifecycle: worktree + containers always cleaned, artefacts always kept under `runs/artefacts/<run_id>/`; `clean_orphans`, `clean_artefacts`, `cache_report` |
| `src/bug_hunter/context/app_context.py` | Per-app knowledge: `AGENTS.md` + the app's parts of the root `CLAUDE.md` |
| `src/bug_hunter/context/repo_map.py` | tree-sitter symbol index + best-effort call graph (NestJS DI aware); `outline`, `find_symbol`, `callers`, `callees`, `tests_for`, `neighbourhood(diff)`; gzip cache per commit under `runs/cache/repo-map/` |
| `src/bug_hunter/context/contracts.py` | Cross-app hints: ally-be client literals ↔ ally-ai / ally-ai-learn routes, SQS producers ↔ consumers |
| `src/bug_hunter/context/scratchpad.py` | Per-run notes file; `compact()` folds old tool turns into it |
| `src/bug_hunter/context/builder.py` | `build_context(node, state)`: declared fields + app context + recall + scratchpad within the node's budget, fixed trimming order |
| `src/bug_hunter/context/tokens.py` | tiktoken when cached, else an overestimate (3 chars/token); budgets enforced at (1 − safety margin) |
| `evals/` | Eval harness: `schema.py` (golden cases), `mine_cases.py`, `run_evals.py` (one `Run` per case, disk guard, oracle check, scoring), `agents.py` (baseline), `metrics.py`; `golden/cases.yaml`, `golden/oracle-status.json`, `results/` |
| `../.github/workflows/bug-hunter-evals.yml` | Manual workflow: full oracle check + baseline on a GitHub runner, reports uploaded as artifacts |
| `~/.bug-hunter/` (`BUGHUNTER_HOME`) | Live runs, kept artefacts (`artefacts/`), caches (`cache/`), spend ledger (`spend.json`); outside the repo so branch switches and `git clean` cannot delete them |
| `src/bug_hunter/memory/` | Long-term memory (chunk 07): records, store (PostgresStore, eval scopes, scrub on write), fingerprints, verdicts, feedback, recall |
| `migrations/0002_verdicts.sql` | `bughunter.verdicts`: diagnosis + fix + reason (CLI now, dashboard in chunk 09) |
| `docs/bug-hunter/notes/CHUNK-NN-NOTES.md` | Per-chunk code map, decisions, open questions |

## Rules that apply to this code (short form; `CONTEXT.md` is canonical)

- Every external call (LLM, GitHub, CloudWatch, Docker) goes through an interface tests can fake.
- Only `models.py` imports provider packages.
- Never read `.env*`, `env/`, `docker.env`, secrets or `/infra/`; never print env values.
- Don't touch anything outside `bug-hunter/` and `docs/bug-hunter/` unless the chunk says so.
