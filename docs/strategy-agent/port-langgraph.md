# Strategy Agent: moving the engine to LangGraph

Agreed with Gopi on 2026-12-07. This plan moves the Strategy Agent's thinking out of the hand-built
runner in ally-be and onto LangGraph in ally-ai, following the Debrief harness pattern. It also
builds the pieces the Product Hub's interviews will reuse. Chunks 13 to 18 carry it out; their briefs
are in `chunks/`.

**What does not change:** what the agent does. `spec.md` still decides scope and behaviour, and every
rule in `CONTEXT.md` still holds. The owner sees the same tab, the same 10 questions and the same
document. Only where the thinking runs, and what it is built with, changes.

## 1. Why

- **One way to build agents.** On 2026-11-04 Ally chose LangChain/LangGraph as the common structure
  for its agents, and on 2026-11-10 decided to use the library's capabilities rather than rebuild
  them. Debrief has moved. The Strategy Agent was built after that on a hand-built runner: run steps
  and checkpoints in tables, a minute tick, a reaper, hand-written retries, fallbacks and a repair
  turn. That is the machinery the direction retires.
- **Reuse.** The Product Hub needs the same question engine (find gaps, research before asking, rank,
  ask, read the answer) for its interviews. Building it once, as LangGraph parts the Strategy Agent
  uses first, means the Hub reuses parts that already run.
- **Cheapest now.** The agent is Dark, nobody has used it, and nothing depends on its engine. Moving it
  later, after the owner relies on it and the Hub builds on it, costs more.

## 2. Where things end up

| Stays in ally-be (system of record, rules in code) | Moves to ally-ai (the thinking, on LangGraph) |
|---|---|
| All `strategy_*` tables, the model, versions, evidence, questions, answers, edits, issues | Every model step: interpreter, researcher, writer, selector, critic, web researcher, drift reader, target sorter and researcher |
| The feed: 10 live questions, refilled from the bench **in the answer's transaction** (rule 7) | The pass graphs: fast pass, deep pass, discovery, drift, target runs |
| Authority: a decided element changes only through the owner (rule 3), checked on every write | Research before asking (rule 4), as a researcher agent with read-only tools |
| The data fence (rule 1): which services and fields a tool may reach, and the scrub | Ranking: the selector's factor scores plus the deterministic formula and the diversity pass, as a pure function with tests |
| Budget: monthly limit, reservations, degrade at 80 %, stop at 100 % (rule 6) | Per-call budget checks inside the run's cap, model order, backup model and circuit breaker |
| Scheduling: which run is due, claims across replicas, the toggle holder as owner | Checkpoints: the LangGraph Postgres checkpointer, thread id = the `strategy_runs` id |
| Run rows and step records the tab shows | Progress: step events written back through a gateway tool |
| Prompts: Skills Store rows and `ally-be/src/prompts/strategy_agent/*.txt`, sent with each run | — |
| Lessons, roleplay themes, the digest email (see §4) | — |
| The API, socket and the admin tab | — |

**The contract** copies `docs/debrief-harness/CONTRACT.md`:

1. ally-be claims a run and loads what it needs (a model snapshot, settings, prompt texts, the run's cap).
2. ally-be calls ally-ai at one endpoint, the strategy runs route (chunk 15 names it).
3. ally-ai runs the graph and acts only through **ally-be gateway tools**, with a short-lived HS256 token
   listing the tools that run may call.
4. ally-ai returns a result: status, step records, spend, refusals.
5. ally-be applies the result.

ally-ai never writes ally-be's database and never holds the gateway secret.

## 3. Shared parts (built here, reused by the Product Hub)

| Part | What it is | Strategy Agent uses it for | The Hub will use it for |
|---|---|---|---|
| **Agent gateway** (ally-be) | One tools route with signed per-run tokens, per-agent tool allowlists, the fence, refusals as answers, a call log | Its 16 read tools and its writes to `strategy_*` | Interview tools (criteria, pieces, questions, routing) |
| **Source tools** (ally-be, behind the gateway) | Product Manual, code (**one** set of code tools, merging today's three copies: the Strategy Agent's, Builder's interview tools and the PM-agent lanes'), wiki, analytics ask, UX friction, known bugs, Roadmap, interview summaries, business numbers, Context Library | Research | Research in every interview |
| **Researcher** (ally-ai) | A LangChain `create_agent` loop with read-only gateway tools that must end in a structured evidence submission; a web variant on Anthropic's server-side search | Gap research and the research pre-check | Research before an interview question |
| **Question engine** (ally-ai) | A subgraph: gaps in → candidates → research pre-check → factor scores → deterministic rank and diversity → a bench of ranked question drafts with formats, each carrying an insight the person answering can learn from (chunk 19) | The feed's bench | Each interview's next questions, from unmet criteria |
| **Critic** (ally-ai) | A structured judge on a different provider from the writer, with a rubric passed in | The strategy rubric | Lock checks on pieces |
| **Code question run** (ally-be + Builder's runner) | A read-only opencode run on Builder's runner that answers one code question with `file:line` citations, or says it couldn't tell. Started by a gateway tool; the answer arrives later as evidence. Same runner as Builder's design run | Questions the quick code tools can't settle ("what breaks if…") | Deep code questions in interviews; the engineering doc is Builder's existing design run |
| **Run guard** (ally-ai) | Budget per call within the run's cap, model order with backup and circuit breaker, `llm_usage` emission, step records | Every model step | Every model step |

Every part takes its specifics (the rubric, the gap shape, the prompts, the tools) as inputs. None of
them names the strategy. Debrief is not changed by this plan. Where Debrief already has a
part (its budget and circuit code, its token service), we copy the pattern or lift it into
`agent_runtime` only if Debrief's behaviour and tests stay unchanged.

## 4. Decisions in this plan

| # | Decision | Why |
|---|---|---|
| P1 | The engine moves; behaviour, tables, API, socket and tab don't | The owner's decisions in `spec.md` §2 stand. A port is not a redesign |
| P2 | **A per-run-kind engine switch** in `strategy_agent_settings` (`be` or `ai`, default `be`), flipped kind by kind as each one passes its evals. The old engine is deleted in chunk 18 | Master keeps a working agent at every step, and each kind is compared before it moves |
| P3 | **Roleplay themes, lessons and the digest stay in ally-be** | Themes is a security-reviewed de-identification pipeline. Moving it would send scrubbed learner text across a service boundary for no gain. Lessons are counting code. The digest is an email built from tables |
| P4 | **Evals first.** Chunk 13 is the simulated-founder harness from the spec (old chunk 04), run against the graph through a fake gateway that serves fixture organisations | The current engine has no eval numbers. Fixture organisations can't be fed through the ally-be tools, so there is no old-engine baseline. The bars are absolute, agreed with the owner before chunk 16 |
| P5 | `AgentToolLoop` stays in `llm-agent` | The Product Manual still uses it. Only the Strategy Agent stops |
| P6 | Library features over custom code: checkpointer, `Send`, `RetryPolicy`, model fallbacks, node timeouts, `with_structured_output`, the stream writer. Each chunk's notes list the features used and any custom code kept, with the reason | The 2026-11-10 decision |
| P7 | LangSmith stays off. Traces go to Ally's own step records | Zero-retention rule |
| P8 | **Code research has two levels (decided 2026-12-07).** Quick facts (does X exist, where, what is it called) use one shared set of code tools plus the repo knowledge packs and capability catalogue `builder-context-refresh` already builds. Deep questions use a read-only opencode run on Builder's runner. No separate code agent, and no fourth copy of code search | The three copies are keyword search over the GitHub API: fine for "does X exist", not for "what breaks if". Builder's runner already checks every repo out read-only for design runs. A runner job takes minutes, so it can't serve every lookup |

## 5. Before chunk 13 starts

- **Is the toggle held in prod?** Run a read-only count of enabled `strategy_agent` rows in
  `admin_feature_toggles`. If someone holds it, the agent is already spending on the old engine, and
  the owner is told the engine will move under them kind by kind (P2). If nobody holds it, keep it
  that way until chunk 18.
- **The ally-ai checkpoint database** (`AGENT_RUNTIME__CHECKPOINT_DB_URL`) is configured in prod, as
  Debrief uses it. Confirm it in chunk 15.
- **Anthropic in ally-ai:** web research needs the provider's server-side search tool through
  `langchain-anthropic`, already a dependency. Confirm it in chunk 16.

## 6. Chunks

| # | Chunk | Outcome | Engine switch after it |
|---|---|---|---|
| 13 | Eval harness | Simulated owner, fixture organisations, judges, fake gateway, a stub-agent report, the bars agreed | all `be` |
| 14 | Agent gateway and source tools | Shared gateway module in ally-be; every Strategy tool and write behind it; the three copies of the code tools merged into one; fence tests moved over | all `be` |
| 15 | Runtime and the fast pass | ally-ai strategy graph package, run guard, checkpointer, the run contract, fast pass end to end | `fast` → `ai` |
| 16 | Question engine, research, deep pass, discovery | Shared researcher, question engine and critic; the code question run on Builder's runner; deep pass and discovery graphs; evals pass the bars | `deep`, `discovery` → `ai` |
| 17 | Drift and target organisations | Drift and both target runs on the graph | `drift`, `targets_*` → `ai` |
| 18 | Switch over and remove | Every kind on `ai`; old passes, research, LLM service and tool wiring deleted; docs, concept card and notes updated | switch removed |

One session and one PR per chunk, each from `master`. Each chunk is merged to `master` before the
next starts. The agent stays Dark throughout unless the owner already holds the toggle (§5).

## 7. Done means

- Every run kind runs on LangGraph in ally-ai, and `strategy-passes.service.ts`,
  `strategy-research.service.ts`, `strategy-llm.service.ts` and the hand-built step and reaper code
  are gone from ally-be.
- The eval harness reports every spec §14 measure at or above the agreed bars, on fixtures and in CI.
- The gateway, source tools, researcher, question engine, critic and run guard are documented as
  shared parts, with a short note on how the Product Hub plugs in its criteria and tools.
- Every `CONTEXT.md` rule still has a test that proves it.
