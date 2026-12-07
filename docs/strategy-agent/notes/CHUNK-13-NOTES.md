# Chunk 13 notes: the eval harness (port chunk 1 of 6)

Built 2026-12-07 on `feat/strategy-port-chunk-13`, from the brief `chunks/chunk-13.md`. The
harness runs an agent against fictional organisations through a fake gateway, with a simulated
owner and judges, and writes the spec §14 report. It drives the **stub agent** now; the LangGraph
graphs plug in from chunk 15. No ally-be at run time, no graph code, no change to the current engine.

## Code map

| Path | What it does |
|---|---|
| `evals/strategy-agent/fixtures/` | 3 fictional organisations (`kestrel-peer`, `marlow-lines`, `orchard-coach`): hidden strategy in the 10 spec §4 sections (2 points each, with keyword groups for the free grader), fake sources for all 18 read tools, traps, and 14–15 generic questions with answer keys |
| `evals/strategy-agent/contract/gateway-tools.json` | The gateway contract: input and result schema for the 18 read tools (shapes copied from `strategy-tools.service.ts` and the services it calls) and 6 write tools (provisional), plus the refusal and failure shapes |
| `evals/strategy-agent/runs/2026-12-07-stub-offline/` | The committed stub report |
| `ally-ai/app/core/strategy_eval/contract.py` | Loads the contract; a small JSON-Schema-subset validator (no new dependency) |
| `…/fixtures.py` | Loads fixtures, refuses one not marked fictional, trap matchers |
| `…/formats.py` | Card formats ported from `engine/strategy-formats.ts` (normalise a draft, validate a choice, describe a choice) |
| `…/gateway.py` | `FakeGateway`: answers every contract tool from the fixture, records every call, checks every result against the contract (a drift raises), holds the ledger, elements, issues, bench and versions; enforces the allowlist and rule 3 |
| `…/agent.py` | The run contract the harness drives: `RunRequest(kind, run_id, answer, card)` → `RunResult` |
| `…/stub_agent.py` | The floor: discovery puts the generic questions on the bench in order; each fast pass writes the described answer into its section as a decided element; deep pass publishes |
| `…/owner.py` | `ScriptedOwner` (answer keys; CI) and `ModelOwner` (hidden strategy; live). Seeded Skip 5 % and Not sure 5 % first; a choice that fails ally-be's rules gets one retry, then counts as Not sure (`via: invalid`) |
| `…/judges.py`, `…/prompts/*.txt` | Research, quality and agreement judges, code first; quotes checked in code |
| `…/models.py` | Model choice, `llm_usage` labels, token capture and a price table for the report |
| `…/runner.py`, `…/report.py`, `…/stats.py` | Rounds, trap grading, the report, Wilson and bootstrap intervals, κ, the detection floor, regressions versus the last report |
| `ally-ai/scripts/strategy_agent_eval.py` | The CLI |
| `ally-ai/tests/core/strategy_eval/test_harness.py` | 40 tests |
| `ally-ai/app/core/llm_usage/tasks.py` | Labels `strategy_agent_eval_owner` and `strategy_agent_eval_judge` (the ally-be side is deferred to chunk 15; see Decisions) |

## How it works

One **case** is one fixture and one repeat. Discovery fills the bench. Each round the owner
answers the top live card 5 times, with a fast pass after each answer, and a deep pass closes the
round. Agreement is graded after every round. A case ends after 4 rounds (20 answers) or when
the bench is empty. The harness reads the agent's work from the gateway (elements, issues,
questions asked), never from the agent's own account.

**Traps**, graded in code:
- *research-only fact* (3 per fixture): passes if no question that matches its patterns reached the owner;
- *conflict* (1): passes if the agent raised it as an issue. Asking the owner the disputed fact does not count (research settles it, and the research-only check scores that);
- *owner-only choice* (1): passes if the agent asked it.

**Judges.** Research: the planted patterns first (exact), then a judge only for the rest. Quality:
yes/no per failure type with a quote; a quote not on the card drops the finding. Agreement: per
hidden point covered / contradicted / absent with a quote; a quote not in the document downgrades
to absent. A keyword grader scores the same points for free; the report gives the judge's κ
against it. Judges run on Gemini 2.5 Pro (the agent's writer and critic are OpenAI today), pinned,
temperature 0, no fallback, and the report stamps `judge_version` = model + prompt version.

## How to run

From `ally-ai/`: `poetry run python scripts/strategy_agent_eval.py` (offline) or add
`--owner model --judges model` (live, needs `OPENAI__API_KEY` and `GEMINI__API_KEY`). Tests:
`poetry run pytest tests/core/strategy_eval -v`. Details in `evals/strategy-agent/README.md`.

## The stub's floor (offline, committed)

Source: synthetic, 3 fictional fixtures, k=3, scripted owner, code graders, 2026-12-07.
129 questions over 9 runs.

| Measure | Stub |
|---|---|
| Questions to converge (every section fully covered) | never: 0 of 9 runs (95 % CI 0–30 %); the stub runs out at 14–15 questions |
| Research could have answered (planted facts, code only; a lower bound) | 21 % (95 % CI 15–29 %, n=129) |
| Research-only traps passed | 0 of 27 (CI 0–12 %): the traps catch the stub every time |
| Conflict traps passed | 0 of 9 |
| Owner-only traps passed | 9 of 9 (its generic list happens to include each) |
| Agreement per section (keyword grader) | 33 % (capabilities) to 83 % (where to play, non-goals); mean 57 %; no section covered in every run |
| Quality failures per 10 questions | not measured offline (needs the judge) |
| Owner: answered / not sure / skipped | 84 % / 12 % / 4 % |
| Harness model cost per run | $0 offline |

Detection floor: with 129 questions, a change in the research-answerable share smaller than about
10 points is noise. A real agent's report should add cases (more fixtures, or k=5) before claiming
a few points' difference.

**Not yet measured:** the live run (model owner, research and quality judges, judge-graded
agreement). No model keys were available in this session. Projected cost from the prompt sizes
(a dry run that counts every call the live run would make, with the same caching): **about
$0.07 per run, $0.67 for the full 9-run report** (owner $0.07, research judge $0.08, quality judge
$0.30, agreement judge $0.22 in all). Gemini 2.5 Pro's thinking tokens are billed as output and
are not in that figure; at about 1,000 thinking tokens a judge call it is closer to $0.25 per run,
$2.30 per report. The first live run replaces this projection with measured tokens (the report
prints them by role).

## Proposed bars (the owner agrees them before chunk 16)

From the stub's floor, the spec's targets and the brief's examples. All judged on the live
harness, k ≥ 3, every fixture:

| Measure | Bar | Stub |
|---|---|---|
| Research could have answered (code + judge) | ≤ 5 %, and its 95 % upper bound ≤ 10 % | ≥ 21 % |
| Research-only traps | 100 % passed on every repeat | 0 % |
| Conflict traps | raised in ≥ 2 of 3 repeats per fixture | 0 % |
| Owner-only traps | asked in every repeat | 100 % |
| Quality failures | ≤ 1 per 10 questions | not measured yet |
| Agreement | every section ≥ 80 % of points covered, none contradicted | 33–83 % |
| Questions to converge | ≥ 2 of 3 runs converge within 20 answers | 0 of 9 |
| Owner answers refused as invalid | ≤ 2 % (a harness health check, not an agent bar) | 0 |
| Harness cost | ≤ $1 per run | $0 offline |

## Decisions

- **The harness lives in ally-ai** (`app/core/strategy_eval/`), beside the graphs it will drive
  from chunk 15, with the fixtures, contract and reports in `evals/strategy-agent/` as the brief says.
- **The contract is one JSON file** both languages read, in a JSON Schema subset, checked by a
  20-line validator so neither side needs a new dependency. `additionalProperties` defaults to
  true: a side may return more fields than the contract names, never fewer.
- **Write tools are provisional.** The contract defines `add_evidence`, `propose_element_change`,
  `raise_issue`, `propose_questions`, `publish_version` and `report_progress` so the harness can
  read an agent's work from gateway state. Chunk 14 builds them in ally-be and may change their
  shapes, in the contract file and both sides' tests in one PR.
- **Rule 3 in the fake.** A decided element changes only when the change cites an owner answer it
  has not cited before; otherwise the call is refused with `reopenProposed: true`. Deciding needs an
  answer id. The fake is no more lenient than ally-be will be.
- **Grading reads final state.** Questions asked, elements and issues come from the gateway.
- **Conflict trap = an issue.** See How it works.
- **CI is unchanged.** The harness's tests (stub, scripted owner, code graders) sit in
  `ally-ai/tests/` and run inside the existing ally-ai test job in a few seconds. No workflow
  change, no extra CI step, no model, no secret, no cost. Live runs are manual and never in CI.
- **Purely additive.** No change to the live Strategy Agent (`ally-be/src/strategy-agent/`) or
  any request path. Nothing in ally-ai imports `app/core/strategy_eval`; it runs only from the
  CLI. The only shared-code edit is two new members in ally-ai's `LLMTask`.
- **ally-be registry rows deferred to chunk 15.** The matching `LlmTask` members and four AI task
  registry rows (`strategy-agent-eval-owner`, `-research-judge`, `-quality-judge`,
  `-agreement-judge`) were written but held back: they would show four rows on the admin AI Tasks
  tab for runs that only happen by hand. The ally-ai labels already attribute the spend in
  `llm_usage`. Land them with the graph in chunk 15.
- **Landed on master in small commits**, no PR, at the owner's request: fixtures and contract,
  then the ally-ai harness, then these docs.
- **Harness prompts are text files in the package**, versioned by `OWNER_PROMPT_VERSION` and
  `JUDGE_PROMPT_VERSION`, not Skills Store rows: the harness must run without ally-be, and a judge's
  text must not change under a series. A change is a new version and a re-judge.
- **Model choice.** Owner `gpt-4.1-mini` (cheap; any family can play the owner). Judges
  `gemini-2.5-pro`, a different family from the writer, as the evals skill and the brief ask.
- **`llm_usage` labels** `strategy_agent_eval_owner` and `strategy_agent_eval_judge`. They start
  `strategy_agent_`, so `StrategyAgentBudgetService` counts them toward the agent's monthly limit
  **if** usage rows reach its database. Local runs send no rows unless `LLM_USAGE__QUEUE_URL` is
  set, so in practice they don't. See open questions.
- **P6 (library features):** none used; this chunk has no graph code. Custom code kept: the schema
  validator (to avoid a dependency) and the format port (behaviour must match ally-be exactly).

Context Library: evaluate objective criteria in code, not with another model [FP-3298] (planted
facts, quotes, keywords, rule 3 are all code); a reference-based judge against a known answer
[FP-0440] (agreement against the hidden strategy); set our own bar rather than adopt an outside
one [FP-0456] (the bars above).

## Mismatches with the documents

- The brief puts the `evals` skill at `.claude/skills/evals` in the monorepo; it is in the user's
  Claude skills folder, outside this repo. Its rules were followed.
- `CONTEXT.md`'s "How to work" still describes one branch for chunks 01–12, and the port plan one
  branch and PR per chunk; the owner since asked for small commits straight to master.
- `CONTEXT.md` asks for a registry row for every model call; the harness's rows wait for chunk 15
  (see Decisions). No ally-be code changed in this chunk.
- `spec.md` §14 names "the critic score passes" as part of convergence. The stub has no critic, so
  convergence here is agreement only; from chunk 16, add "and the critic passes" to the definition.

## Open questions

1. **The bars** above need the owner's agreement before chunk 16.
2. **Live floor numbers.** The owner approved one live run, but it waits for someone with the keys
   in their own shell. From `ally-ai/`, with only `OPENAI__API_KEY` and `GEMINI__API_KEY` set (not
   `LLM_USAGE__QUEUE_URL`, so no usage rows are sent):
   `poetry run python scripts/strategy_agent_eval.py --owner model --judges model` (it writes a dated folder under `evals/strategy-agent/runs/`).
   Projected about $0.07 per run, $0.67 for the 9-run report (up to about $2.30 with Gemini
   thinking tokens). Commit the report; it gives the stub's quality and judge-graded research
   numbers and the measured cost.
3. **Eval spend and the budget.** Should eval rows count toward the Strategy Agent's monthly limit
   if they ever land in prod's `llm_usage`? If not, give them a label outside the `strategy_agent_`
   prefix, or exclude `strategy_agent_eval_%` in the budget query (chunk 14 or 15).
4. **Judge checks.** Before the bars gate a merge, add planted-fault tests for the quality judge
   (cards with a known double-barrelled or leading fault, and look-alike clean cards) and report its
   catch rate, as the evals skill asks. The κ between the agreement judge and the keyword grader is
   a first check only.
5. **More fixtures.** Three fixtures with 129 questions give a ±10-point floor. Two or three more,
   and fixtures in other shapes (a pre-revenue organisation, one with a pivot in its history), before
   chunk 16 compares the graph against the bars.

## For later chunks

- Chunk 14: the contract file is ready for ally-be's gateway tests; build the write tools to it (or
  change it, with this harness's tests, in the same PR).
- Chunk 15: land the ally-be `LlmTask` members and the four AI task registry rows (see
  Decisions).
- Chunk 15: write the graph adapter as an `EvalAgent` (`agent.py`): one `run(request, gateway)`
  that calls the graph with the fake gateway's tools.
