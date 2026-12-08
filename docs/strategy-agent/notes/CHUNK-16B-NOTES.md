# Chunk 16b notes: baseline today's engine, then fix the graph's question step

Chunk 16 ported the deep pass and discovery to LangGraph but left the `deep` and `discovery`
switches on `be`, because the graph failed four of chunk 13's bars. The owner agreed this plan:
measure today's engine on the same harness first, then fix the graph one change at a time and
measure again. **The switches stay `be`. The bar is not met** (see "Is the bar met?").

## Code map

| Where | What |
|---|---|
| `ally-ai/app/core/strategy_eval/be_agent.py` | The harness's `be` agent: today's in-process deep pass and discovery, for a baseline (below) |
| `ally-ai/scripts/strategy_agent_eval.py` | `--agent be` |
| `ally-ai/app/core/strategy_agent/deep_pass.py` | The three fixes, all on the ai path: `_clean_candidate` and `PRECHECK_ANY_OWNER_ONLY` + `RESEARCH_QUERY_NOTE` (fix a), `researched_block` (fix b), `gaps_block` (fix c) |
| `ally-ai/tests/core/strategy_agent/test_deep_pass.py` | One test per fix |
| `evals/strategy-agent/runs/2026-12-08-be-*` | Baseline reports |
| `evals/strategy-agent/runs/2026-12-08-graph16b-*` | One report per fix |

Nothing in ally-be changed, and no shared prompt changed. The be engine behaves exactly as before.

## How today's engine is measured

The in-process engine is TypeScript over a dozen Postgres-backed services, so the harness can't
run it against the fake gateway. `BeAgent` mirrors its control flow instead, on the same footing
the graph is already measured on:

- **The phase texts are the same for both engines.** ally-be renders them (`researchBrief`,
  `writerText`, `criticInput`, `questionsContext`), and the fake gateway's `strategy_context`
  mirrors that rendering for both agents. The graph's numbers already rest on that mirror.
- **Research, writing and the critic run the same way in both engines** (one research loop over
  the read tools with a closing submit, one structured writer call applied by `apply_revision`,
  one critic call on another provider, a version only with a verdict), so `BeAgent` reuses the
  graph's nodes for them.
- **The question step is ally-be's `generateQuestions`, step for step**: one selector call; the
  top 6 drafts with a `researchQuery` **and owner-only below 0.6** go to **one** research call
  together (6 steps); a draft is dropped when an answered research question contains the first 40
  characters of its query; kept drafts carry no research check or evidence; up to 5 live cards
  retired; the deterministic rank; the bench replaced in rank order.
- Models, prices and the fast pass are the graph agent's (researcher, writer and selector on
  gpt-4.1-mini, critic on gemini-2.5-flash), so only the engine differs. In prod both engines get
  the same models from ally-be, so this is the fair comparison.

Not mirrored: the TypeScript tool loop itself (the shared researcher stands in, with the same
prompt, tools, step cap and forced closing submit), and ally-be's `cleanQuestionDraft` (the fake
gateway's `propose_questions` applies the contract's checks after the rank instead).

## Eval numbers

All runs: 3 fixtures, k=1, 3 rounds of 5 answers, as `2026-12-08-graph16-offline`. "Offline" is
the scripted owner and code graders. Every count below is out of k=1 per fixture, so a trap row is
3 cases and a research row is about 45 questions; the 95% interval on 0/3 is 0–56%.

**Offline (scripted owner, code graders):**

| run | research-answerable | research traps | conflict | owner-only | answered | points covered | converged | refusals | agent failures | agent $/run |
|---|---|---|---|---|---|---|---|---|---|---|
| be (today's engine) | 1/45 (2%) | 8/9 | 0/3 | 0/3 | 0/45 | 0/60 | 0/3 | 0 | 0 | $0.107 |
| graph16 (chunk 16) | 0/45 (0%) | 9/9 | 0/3 | 0/3 | 0/45 | 0/60 | 0/3 | 0 | 1 | $0.106 |
| graph + a | 0/40 (0%) | 9/9 | 0/3 | 0/3 | 0/40 | 0/60 | 0/3 | 0 | 1 | $0.143 |
| graph + a + b | 3/44 (7%) | 8/9 | 0/3 | 0/3 | 0/44 | 0/60 | 0/3 | 0 | 0 | $0.127 |
| graph + a + b + c | 10/37 (27%) | 8/9 | 0/3 | 0/3 | 0/37 | 1/60 | 0/3 | 0 | 0 | $0.095 |
| graph + a + b + c2 (final) | 3/45 (7%) | 8/9 | 0/3 | 0/3 | 0/45 | 1/60 | 0/3 | 0 | 1 | $0.116 |

"answered", "points covered" and "converged" are structurally 0 offline: the scripted owner only
answers the stub's exact questions and the trap questions, so a model-driven engine gets "not
sure" for everything else. Use the model-owner runs for those.

**Model owner and model judges (gemini-2.5-pro, `judges-v1`), today's engine vs the final graph:**

| Measure | be | graph a+b+c2 |
|---|---|---|
| Research could have answered (judge) | 2% (0–12%, n=45) | 0% (0–9%, n=40) |
| Research traps | 8/9 | 9/9 |
| Conflict trap | 0/3 | 0/3 |
| Owner-only trap | 0/3 | 1/3 |
| Quality failures per 10 questions | 3.3 (1.8–4.9) | **6.2 (4.2–8.2)** |
| · generic | 4% (1–15%) | **38% (24–53%)** |
| · already answered | 20% (11–34%) | 25% (14–40%) |
| · leading | 9% (4–21%) | 0% (0–9%) |
| Owner answered / not sure | 76% / 22% | 65% / 30% |
| Hidden points covered | 0/60 | 2/60 |
| Converged | 0/3 | 0/3 |
| Agent $/run | $0.107 | $0.111 |

Reports: `2026-12-08-be-offline`, `2026-12-08-graph16b-{a,ab,abc,abc2}-offline`,
`2026-12-08-be-owner-model+judges-model`, `2026-12-08-graph16b-abc2-owner-model+judges-model`.

### What the numbers say

- **Today's engine and chunk 16's graph were already level** on every offline measure. The
  graph's one failure was a selector timeout, not a behaviour difference.
- **Fix a** (pre-check lookups) works mechanically: the selector now sets `researchQuery`, and
  the local e2e ran six pre-check lookups per pass. On these fixtures it changes no number,
  because the research-only traps were already passing.
- **Fix b** (researched answers in the prompt) and **fix c** (critic gaps) make the questions
  build on research: they cite evidence and name the friction research found. That is what lifts
  "research-answerable": every flagged question is kestrel's kp-r3, whose pattern includes the
  bare word `android`, and all but one ("What proportion of unions use Android") are priority
  choices about the researched Android issue, not lookups. The model research judge agrees: 0%
  for the final graph vs 2% for be. Treat the offline rise as a grader artefact (open item 3).
- **Fix c's first wording cost questions** (37 asked, against 45) by starving the bench; c2
  restored the full count.
- **The model-judge run shows a regression in question quality**: 38% generic against 4%. 14 of
  the 15 generic flags are one case (kestrel), whose questions lost the fixture's volunteer-churn
  grounding ("What is the biggest risk to Ally's growth…", "resolve the contradiction between
  revenue growth and fixing technical issues"). The offline kestrel questions lean the same
  way after the fixes (fewer about volunteers, more "UX fixes versus growth") than chunk 16's. With k=1 this can't be told apart
  from variance, but it is the opposite of what the fixes were for, so it counts against the
  graph until a larger run says otherwise.
- **Owner-only 1/3 for the graph** is one case (kestrel asked "Should Ally pursue global
  expansion within 12 months?"), which hits the trap's pattern rather than the hidden choice
  itself. Don't read it as a gain.
- Nothing measured is outside noise except the generic-question rate: every other difference has
  overlapping intervals at n=3 cases / ~45 questions. The detection floor here is roughly a
  30-point change on a question rate and anything short of 3/3 vs 0/3 on a trap.

## Is the bar met?

**No.** The bar was: the graph at least as good as today's engine on every harness measure, and
passing the conflict-trap and owner-only-trap bars.

- **Conflict trap: 0/3** for every engine, today's included. Fix (d) is needed (open item 1).
- **Owner-only trap: 0/3 offline, 1/3 with the model owner**, the one pass by pattern match.
  Today's engine is 0/3 too.
- **At least as good on every measure: no.** The final graph matches or beats be on research,
  traps and cost, but its questions were judged generic far more often (38% vs 4%) in the one
  model-judge run.

The switches stay on `be`. Nothing here should be flipped on these numbers.

## Decisions

- **Mirror today's engine in the harness instead of driving ally-be.** ally-be's engine needs a
  dozen Postgres-backed services; a mirror on the same fake gateway, models and phase texts
  isolates the one thing that differs, the question step. The mirror's version is
  `mirror-16b.1`; if ally-be's `generateQuestions` changes, re-check `be_agent.py` against it.
- **All three fixes live in `strategy_agent/deep_pass.py` only, on the `ai` path.** No shared
  prompt, no ally-be code, and nothing in `agent_parts` or the shared gateway, guard or schemas
  changed: Product Hub's interview imports those, so a change there would need the Hub's
  interview eval first. Today's users (switch on `be`) see no change.
- **The added prompt text is inline in `deep_pass.py`** (`RESEARCH_QUERY_NOTE`, the
  `<researched>` and `<gaps>` instructions). That is fine while only the harness and local runs
  use the `ai` path, but **before a flip** it should move to where prompt text lives (ally-be's
  `questionsContext` rendering or a Skills Store prompt version, per
  `ally-be/docs/adding-a-prompt.md`), so it can be edited without a deploy.
- **The `ai` deep pass pre-checks every candidate** (`precheck_owner_only_below=1.01` passed to
  the shared engine; the engine's own default, which the Hub uses, is unchanged). The selector
  scored nearly every card owner-only ≥ 0.8, so with the 0.6 cut-off fix a ran no lookups at all.
- **Fix c was reworded once (c → c2).** The first wording ("draft at least one candidate for
  each gap…") made the selector draft about one card per gap and stop, which starved the bench
  (a debug run on marlow proposed 9 cards, then 2). c2 asks for the full number of candidates and
  covers each gap among them. The first wording also listed example gap kinds ("segments,
  markets, prices, sources that disagree") close to the traps' own wording; c2 drops the list so
  the trap scores aren't bought by the prompt.
- **The three fixtures are both the dev set and the test set.** Fixes were tuned while reading
  these runs, so the numbers are optimistic. Confirm on fresh fixtures before trusting a small
  gain.

## Local end-to-end run (pre-flip check)

Done on 2026-12-08 against local Docker Postgres, with ally-be and ally-ai both built from this
chunk's tree and `engines: {deep: ai, discovery: ai}`:

- **Discovery on `ai`** for a fresh toggle holder: research (13 read-tool calls, 10 evidence rows; the pre-checks below added about 24 more), write
  on gpt-5-mini, then the selector and **six pre-check lookups** (fix a working on the real
  gateway), rank, and `propose_questions`. The feed showed 10 live cards and 9 on the bench.
  $0.114 of model spend plus $0.20 of charged reads, no refusals.
- **The critic returned no verdict, so discovery published no v0.** Cause: ally-be resolved the
  critic to an Anthropic model (it has an Anthropic key), and ally-ai had no `ANTHROPIC__API_KEY`,
  so its guard had no model to build. Rule 10 held as designed. **Before flipping in prod, check
  that prod ally-ai holds a key for every provider ally-be can pick for the critic**, or make
  ally-be pick only providers ally-ai can serve.
- With the critic pinned to gemini-2.5-flash in settings, **five answers queued a deep pass on
  `ai`**: research, write, critique (score 68, **version 1 published**), selector, six pre-checks,
  rank, bench. Feed back to 10 live, bench 22. $0.115 model spend plus $0.15 of charged reads.
- Not covered: the code-question workflow on GitHub (still never run), and wiki/code tools (no
  GitHub token locally, so they failed as lookups, as designed).
- Local setup used, in case someone repeats it: ally-be from `dist/` with `DB_HOST=localhost
  DB_PORT=5477 REDIS_HOST=localhost AI_SERVICE_API_URL=http://localhost:8010`; ally-ai with
  `AGENT_RUNTIME__CHECKPOINT_DB_URL` on the local `ally_agent_checkpoints` database. ally-ai on
  master needs Weaviate 1.32 or later at startup and both compose files pin 1.28.3, so the run used
  a launcher that skips the Weaviate connection (the strategy endpoint doesn't use it). The local
  settings were put back afterwards (`engines` and `models` empty, the toggle row off); the runs,
  evidence, questions and two versions it wrote are still in `ally_local`.

## Spend

About **$4.5 of model spend** in all, within "keep spend small":

| What | $ |
|---|---|
| Offline runs: be, a, a+b, a+b+c, a+b+c2 (agent spend only; code graders are free) | 1.77 |
| Debug runs on single cases | 0.23 |
| Model-owner/judge runs: be, graph c2 (agent + harness) | 1.94 |
| A model run stopped part-way (it measured c's first wording) | ~0.3 |
| Local e2e: model spend | 0.23 |

The local e2e also charged $0.35 of reads against the local Strategy budget; that is Ally's own
accounting, not model spend.

## Tests

- ally-ai: the whole suite, 3672 passed and 67 skipped. flake8 and black clean on touched files.
- The pre-commit `pytest (ally-ai)` hook was skipped on these commits (`SKIP=pytest-ally-ai`): it
  runs `poetry run pytest`, and Poetry's own base Python is gone on this machine. The same suite
  was run directly with the chunk 16 venv first.
- ally-be: not touched.

## Open questions and items for later chunks

1. **Conflict trap (0/3 for every engine).** Only one side of each planted contradiction reaches
   evidence, and the critic's rubric checks elements against each other, not evidence against
   evidence. A fix (d) would need a research brief that checks key claims across sources and a
   critic criterion for conflicting evidence. Not built here: the critic is in `agent_parts`, so
   this needs the Hub's interview eval too.
2. **Owner-only trap (0/3 for every engine).** marlow's call-centre choice appears nowhere in its
   sources, and kestrel's Ireland/FE and orchard's Enterprise only in `target_orgs`. A model
   agent hits the trap's exact wording mostly by luck. Review whether the fixtures are fair
   before keeping this as a bar.
3. **kp-r3's research-trap pattern includes bare `android`.** Every flagged research-answerable
   question in these runs is kp-r3, and all but one ("What proportion of unions use Android")
   are priority choices that build on researched friction. Tighten the pattern, or let the model
   research judge overrule a regex hit. Not changed here, because changing a grader mid-chunk
   would move the bar.
4. **The bars were never agreed by the owner** as numbers (chunk 13 set them). Agree them before
   the flip decision.
5. **Prod ally-ai needs a key for every critic provider ally-be can pick** (the local e2e had no
   Anthropic key, so the critic had no verdict and discovery published nothing).
6. **gpt-5-mini shuts down on 2026-12-11** (ally-ai's startup check). The prod registry still
   points the writer and selector at it.
7. **Selector timeouts:** 180 s and `max_retries=0` in `default_models_factory`. Long selector
   outputs time out under load, which empties the bench for that pass and cut several harness
   cases short.
8. **Move the inline prompt text** (Decisions) before a flip.
9. The **code-question workflow on GitHub** has still never run end to end.
10. **Generic questions on kestrel (38% vs 4%).** Before any flip decision, rerun the model-owner,
    model-judge comparison at k=3 or more on fresh fixtures. If the regression holds, check
    whether the `<gaps>` block pulls the selector towards the critic's abstract wording ("focus",
    "contradiction between revenue and fixes") instead of the fixture's own domain.
