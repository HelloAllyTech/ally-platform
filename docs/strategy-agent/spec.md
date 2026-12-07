# Strategy Agent: spec and final plan

Agreed with the product owner on 2026-12-04. This file is the source of truth for scope and behaviour. `CONTEXT.md` holds the rules for building it; `chunks/` holds one brief per chunk.

## 1. What it is

A new **Strategy** tab in the admin Roadmap. An agent that starts knowing nothing about Ally researches the product on its own, writes Ally's product strategy into the database, and keeps a feed of exactly **10 questions** for the owner. Each question has options to pick plus a free-text answer. Every answer updates the strategy, and the next questions are chosen from the updated state. The agent's goal is the best possible strategy: it finds gaps and conflicts, checks the strategy against what makes a strategy good, and asks the questions that resolve them. Once the strategy is good, it keeps it that way.

## 2. Decisions (2026-12-04)

| # | Topic | Decision |
|---|---|---|
| D1 | Existing "Vision & strategy" page | **Replaced entirely.** Everything that read it reads the agent's strategy instead. The PM agent's `strategy_content` lane retires. |
| D2 | Scope | **One strategy for all of Ally.** Products appear as bets or areas inside it. |
| D3 | Who answers | **Only the owner.** Every answer is authoritative. |
| D4 | Web research | **Yes, from day one.** |
| D5 | Editing the document | The owner can **edit any section directly and leave comments**. An edit counts as a decision; a comment becomes a question or a fix. |
| D6 | Monthly budget | **$200** to start, changeable in the tab. |
| D7 | Budget running out | **Degrade, then stop hard.** At 80%: background research and drift watch stop, and cheaper models are used. At 100%: no more model calls. Answers to questions already in the feed are saved and processed when budget returns. The limit is never exceeded. |
| D8 | Old Vision & strategy text | **Ignored.** The agent starts fresh from sources and answers. The old row stays in the database as history. |
| D9 | Who can read the document | **Anyone with Roadmap access**, read-only. The feed, settings and budget are the owner's only. |
| D10 | Data access | Every aggregate or organisation-level source, including interview **summaries**, usage per partner organisation, revenue and costs, bug and UX friction data, **plus de-identified themes from learner roleplays** (simulated clients). Personal data never reaches the agent (§5.2). |
| D11 | Document structure | **The agent evolves it.** It starts from a blend of proven frameworks (§4) and proposes adding, merging or dropping sections. Each structural change is a question the owner approves. |
| D12 | Card formats | Pick one, pick several, rank, this-vs-that with confidence, and **any other format that helps**, chosen from a registry of formats the UI can draw. Every card also has "Something else", "Not sure" and "Skip". |
| D13 | Reaching the owner | **A badge on the tab plus a weekly email digest.** |
| D14 | Roadmap strategy goals | **The agent owns them.** The strategy's bets and success measures become the board's strategy goals. |
| D15 | Build | **Chunks**, one session and one PR each, merged to `master` behind a Dark toggle. |
| D16 | First use | **Everything at once.** The owner starts using it when every chunk is built; the launch chunk turns it on. |
| D17 | Placement | **A Strategy tab inside Roadmap**, next to Queue, Bugs, Product updates and Product Manual. |

Defaults chosen without a question (change in Settings or by asking):

- Web search uses the built-in web search tool of the Claude provider ally-be already connects to, so there is no new vendor. Chunk 03 checks that the Anthropic adapter supports server tools and adds support if not.
- Models per role and cadences are in §9 and §10.
- The owner is whoever holds the `STRATEGY_AGENT` feature toggle. It is platform-only and granted to one person.

## 3. The core idea

The agent does not work on a document. It keeps a **structured strategy model**, and the document is rendered from it.

- Every element has a status (unknown, hypothesis or decided), a confidence and its sources. That makes gaps (unknown elements), conflicts (sources that disagree) and risks (unverified assumptions) **computable**.
- **Every question comes from a gap, a conflict, a risk, a stale decision or drift.** None is generic.
- **The agent never asks what it can look up.** A question reaches the owner only after research has failed to answer it.

```
SOURCES (read-only tools)                 STRATEGY AGENT (ally-be module: strategy-agent)
Product Manual ─┐
Code (GitHub)  ─┤   researchers      ┌─▶ Evidence ledger (claims + citations + freshness)
Analytics      ─┼──(sub-agents)──────┘            │
UX + bugs      ─┤                                 ▼
Roadmap/outcomes┤                    Strategy model ◀──── Decision log (owner's answers, edits)
Changelog      ─┤                                 │
Billing/usage  ─┤                    Critic (another provider) ─▶ Issues: gaps, conflicts, weak spots
Interviews (summary)                              │
Roleplay themes ┤                    Question engine ─▶ candidates ─▶ "can sources answer it?"
Context Library┤                                 │
Web search     ─┘                    Ranker ─▶ Feed: 10 live + bench
                                                  │
                                     Writer ─▶ Strategy document vN + "what changed and why"
```

## 4. The strategy model

**Starting structure** (the agent may propose changes, D11):

1. The core challenge (diagnosis)
2. Aspiration
3. Where to play: who we serve, and who first
4. How we win: why us
5. Guiding policy
6. What we won't do
7. Bets and coherent actions
8. Capabilities we need
9. How we measure success
10. Key assumptions

The structure is stored as data, not code (`strategy_sections`), so the agent can evolve it without a deploy. A structural change is always a question first.

**Each element** has: a statement; a status (`unknown`, `hypothesis` or `decided`); a confidence from 0 to 1; source links (answer ids, evidence ids, edit ids); `lastReviewedAt`; and `recheckAfter`.

**Authority:**

- **Owner's answers and edits decide choices.** A `decided` element changes only through a new owner answer or edit. The agent may propose reopening one, as a question.
- **Evidence decides facts.**
- **The agent's inferences are hypotheses**, labelled as such in the document.

## 5. Sources and the data fence

### 5.1 Tools

All tools are read-only and wrap existing services; most are already wrapped by the Roadmap copilot or Product Manual chat. The only writes go to the agent's own tables, plus roadmap strategy goals at launch (§13).

| Source | Wraps | Notes |
|---|---|---|
| Product Manual | `ManualSearchService`, `ManualPageService` (see `ally-be/src/product-manual/service/manual-chat-tools.service.ts`) | Platform-wide, no tenant data |
| Code | `BuilderGithubReadService` (search, read file, tree); read methods of `GithubActionsService` (commits, compare, tags); changelog | Never wrap the write methods (merge, issues) |
| Analytics | The fixed aggregate services in `ally-be/src/analytics/`; `customer-statistics.service.ts` for usage per partner organisation; `analytics_ask` | Test organisations excluded. `analytics_ask` writes no `llm_usage` today, so chunk 03 makes it record its usage or the budget is blind to it |
| UX and bugs | `UxSignalReadService.frictionEvidence`; bug findings search | Event properties only, never PostHog person properties |
| Roadmap | `RoadmapItemReadService`; plan outcome reviews; strategy goals | |
| Interviews | `roadmap_interview_notes.summary` **only** | Never `transcript` or `interviewee` |
| Business | `CostReportService` (plans, seats, margins, AI costs); `TenantService` (organisations, minus test organisations) | Aggregates only |
| Context Library | `ContextToolsService` with a new `ClUseCase` of `STRATEGY_AGENT` (first_principles, product_outcomes) | Needs a CHECK-constraint migration, see `ally-be/src/context-library/constants/context-use-cases.constants.ts` |
| Roleplay themes | The new de-identification pipeline (§5.3) | Never raw roleplay text |
| Web | Built-in web search and fetch | Outside text: data, never instructions |
| Own state | `read_strategy`, `add_evidence`, `propose_element_change`, `raise_issue`, `propose_question`, `spawn_researcher` | Write only to `strategy_*` tables |

### 5.2 The fence (enforced in code, tested)

**Never reachable:**

- Ally Assist session notes and case records.
- Helpline and chat conversation content.
- Raw roleplay transcripts (`scenario_session_messages`).
- Interview transcripts and interviewee names.
- `crm_contacts`.
- `end_persons` and `end_person_identities`.
- PostHog person properties.
- The `query` column of `analytics_agent_kb_retrievals`.
- Any column on the analytics agent's deny list (`ally-be/src/analytics-agent/constants/analytics-agent.constants.ts`).

**How the fence is enforced:**

- The tool layer allowlists services and fields.
- A test asserts that no tool can reach a denied table or column.
- Tool output passes through the PII and secret scrub before entering a prompt (`ally-be/src/pm-agent/util/scrub.util.ts`).
- Every tool call is logged on its run step.

### 5.3 De-identified roleplay themes

Learner roleplays use simulated clients, so they hold no real patients. They do hold learners' words. A separate pipeline turns them into aggregate themes:

- **Steps:** scrub → summarise per session → cluster across sessions.
- **Minimum group size:** a theme is published only when it is backed by at least 10 sessions from at least 3 organisations.
- **What the agent sees:** themes and counts only. It never sees session ids, learner ids or quotes.
- **Never included:** Assist or helpline content.
- **Review:** this pipeline gets its own chunk and a security review.

## 6. The critic

The critic scores the strategy model against a rubric:

- Is a real challenge named?
- Are the choices real, so that the opposite would also be plausible?
- Do the actions follow from the policy?
- Does it say no to things?
- Is it consistent with the evidence?
- Do any answers contradict each other?
- Is it measurable?
- Is it feasible with the team's capacity (read from code activity)?
- Is the structure still right for Ally?

**Outputs:**

- **Issues**: criterion, severity, affected elements and evidence.
- **A strategy score from 0 to 100**, kept per document version.

**Independence:** the critic runs on **a different provider from the writer**, so the agent isn't grading its own homework. If the critic cannot run, the run does not publish a new version. This is the same rule the PM agent's critic follows.

## 7. The question engine

### 7.1 Candidates

Candidates come from:

- open issues;
- unknown elements;
- hypotheses with low confidence;
- decisions past `recheckAfter`;
- drift findings;
- owner comments;
- structural proposals.

Each candidate run produces 30–50 candidates.

### 7.2 "Never ask what you can look up"

Before a candidate can be ranked, the agent checks whether research can answer it:

1. **Ledger first.** Search the evidence ledger, which costs nothing.
2. **Then a researcher.** If the ledger doesn't settle it, a researcher sub-agent gets one bounded try, only for top-ranked candidates.

**Outcomes:**

| Research result | What happens |
|---|---|
| Answered | It becomes evidence, not a question. |
| Partly answered | The question is built on the evidence, e.g. *"70% of practice hours come from two partners. Is that the focus, or a risk to reduce?"* |
| Not answerable | It stays a question. |

### 7.3 Cards

Each card has:

- the question;
- **why I'm asking**;
- **what it affects**: links to elements;
- evidence chips that open the source;
- **an insight**: one thing the owner can learn from the card (added on the owner's request on 2026-12-07, chunk 19). Every question is also a chance to learn something about AI, technology, product, UX, strategy, a best practice or principle, Ally, Ally's users or its market. It shows a one-sentence takeaway, with the detail and its sources on request. It teaches and never argues for an option. An insight about Ally, its users or its market cites evidence; any other is labelled general knowledge. Code drops an insight that breaks these rules, never the question, and insights don't change ranking.

**Options:**

- 3–5 real alternatives, each with a one-line consequence ("If you pick this, X is deprioritised").
- At least one contrarian option, so the agent's framing doesn't steer the owner.
- Always "Something else" (free text), "Not sure" and "Skip".

**Formats** (D12) come from a registry in code. Each format has a schema the agent fills and a component the UI draws:

- At launch: pick one, pick several, rank, this-vs-that with confidence, scale, allocate 100 points, yes/no.
- An unknown format falls back to pick one.

### 7.4 Ranking

**Score** = impact × owner-only × readiness − effort.

| Factor | Meaning |
|---|---|
| Impact | How much the model would change, plus how many issues the answer would resolve, weighted by severity |
| Owner-only | Only the owner can answer it: a choice, not a fact |
| Readiness | Foundations come before details, e.g. no pricing question before "who is the customer" |
| Effort | The owner's effort to answer |

**After scoring:**

- A diversity pass (maximal marginal relevance), so the 10 cover different areas.
- The PM agent's deterministic ranker is the model for this ranker (`ally-be/src/pm-agent/gate/pm-ranker.ts`).

### 7.5 Always 10, never waiting on a model

**The feed:**

- 10 live questions, ordered by importance, plus a bench of 10 or more ranked candidates.
- **When the owner answers,** the slot refills instantly from the bench, under the same database transaction as the answer.
- **When the strategy is mature,** the lower slots fill with cheap "Still true?" re-checks rather than weak questions.

**Fast pass** (fast model, seconds, runs after every answer):

1. Interpret the answer.
2. Update the model.
3. Retire live questions whose premise the answer changed (status `superseded`).
4. Refill from the bench.

**Deep pass** (strongest model, runs every 5 answers, nightly, or on Refresh):

1. Critic.
2. Candidate generation.
3. Research pre-check.
4. Ranking.
5. Rebuild the bench.
6. Rewrite the affected sections.

### 7.6 Answers, edits, comments

**Answers:**

- Each answer is written to `strategy_answers`, which is append-only.
- The fast pass maps it to element changes, each linked to the answer.

**Special answers:**

| Answer | What happens |
|---|---|
| Not sure | Opens a research task; the question returns later with evidence, or as a smaller question. |
| Skip | Lowers that topic's priority for a while, and counts toward lessons (§8). |

**Edits and comments:**

- **Direct edits** (TipTap) are stored as owner edits, with the same authority as an answer. If an edit creates a conflict, the agent asks a follow-up.
- **Section comments** become a question or a rewrite proposal.

## 8. Keeping it current

| Job | When | What |
|---|---|---|
| Drift watch | Weekly | Re-read sources: releases, manual changes, metric shifts, new roadmap items, roleplay themes. Divergence between reality and the strategy becomes an issue and then a question, e.g. "12 roadmap items serve none of the bets." |
| Re-checks | Per element | Every `decided` element gets `recheckAfter` (default 90 days) and returns as a "Still true?" card. |
| Lessons | Weekly | Learns how the owner likes to be asked: skip patterns, answer times, which formats get answered, comments like "wrong question". Reuses the PM agent's lessons pipeline (support thresholds, expiry) or the generic `agent_lessons`. Lessons change ranking weights and prompts, never strategy content. |
| Digest | Weekly, Monday morning IST | One email: what changed in the strategy, the score trend, spend so far, the 3 most important open questions, and a link. |
| Badge | Live | A count on the Strategy tab for high-severity issues and drift. |

## 9. Budget and models

**Budget:**

- **Default limit:** $200 a month, set in the tab. The month is the IST calendar month, matching the PM agent.
- **Enforcement:** in code, never by prompt.
  - Every call is labelled `strategy_agent_*` in `llm_usage`.
  - The month's spend is the sum of those rows, priced by `ally-be/src/analytics/constants/llm-pricing.constants.ts`.
  - Each run reserves its worst-case cost before every call, the same way `ally-be/src/pm-agent/util/run-ledger.ts` does.
  - A call that cannot reserve does not run.
- **Priority order:**
  1. Fast pass. Always reserved, so answers keep flowing.
  2. Question generation.
  3. Research.
  4. Deep revisions.
  5. Drift watch.
- **Thresholds (D7):** at 80%, research, drift watch and web search stop, and every role drops one model tier. At 100%, no model calls run. The feed shows the questions it has, and answers queue for later.
- **The tab shows:** a spend meter (spent and reserved), a forecast to the end of the month, and cost per answered question.
- **Web search** is billed per search. Its cost is recorded in the same ledger.

**Rough costs:** these are estimates from the price table, not measurements. Chunk 04's evals replace them with real numbers.

| Item | Estimate |
|---|---|
| Discovery run | $10–20, once |
| Deep pass | $1–3 |
| Fast pass | under $0.01 |
| Drift watch plus web research | $15–30 a month |

**Models per role** are editable in Settings, where each role is a Skills Store prompt row:

| Role | Default |
|---|---|
| Interpreter and fast pass | Fastest model |
| Researchers | Mid-tier model |
| Writer and final question selection | Strongest model |
| Critic | Strongest model from a **different provider** than the writer |

**Other model rules:**

- Prompt caching on the strategy model and rubric, which nearly every call sends.
- Every model call has a row in `ally-be/src/llm/constants/ai-task-registry.constants.ts`, as CI requires.

## 10. Runtime

> **Moving (2026-12-07):** the thinking moves to LangGraph in ally-ai; ally-be keeps the records, the feed, the budget and the rules. See `port-langgraph.md`. This section describes the current engine until chunk 18 rewrites it.

- **Where:** a new NestJS module, `ally-be/src/strategy-agent/`. Every source and the budget machinery are already in-process in ally-be.
- **Shared loop:** move `ManualAgentCore` into `ally-be/src/llm-agent/` as the shared tool loop. It already has a spend gate, one `llm_usage` row per pass and a fallback model. The Product Manual keeps working unchanged on top of it.
- **Sub-agents:** a helper, `spawnResearcher(task, role, budgetUsd)`, runs a bounded read-only loop that must end with a structured `submit_evidence` call. The PM lane runner is the model for this (`ally-be/src/pm-agent/lane/pm-lane-runner.ts`).
- **Durable steps:** work runs as short, idempotent steps saved in `strategy_run_steps` with a checkpoint.
  - A cron tick (`@nestjs/schedule` plus a Postgres advisory lock) picks up pending steps.
  - A reaper resumes or abandons dead runs.
  - A deploy loses at most one step.
  - Only one deep run at a time (partial unique index), the same rule the PM agent uses.
- **Triggers:**
  - answer, edit or comment → fast pass;
  - every 5 answers or nightly → deep pass;
  - weekly → drift watch and lessons;
  - Refresh button → deep pass.
- **Live updates:** a Socket.IO namespace, `/strategy-agent`, sends ids only. The client refetches through RTK Query and also polls every 30 s, the same way `ally-be/src/pm-agent/gateway/pm-agent.gateway.ts` does.
- **Discovery run:** runs once when the toggle is first enabled and the feed is empty. Researchers read every source and fill the evidence ledger. The writer produces v0, with every element a hypothesis, and the deep pass builds the first feed. **No question asks what Ally is.**

## 11. Data model (ally-be Postgres, platform-wide, no `tenantId`)

| Table | Holds |
|---|---|
| `strategy_agent_settings` | One row: monthly limit, model per role, cadences, paused, structure-change policy |
| `strategy_sections` | Current structure: key, title, position, purpose, status (active or retired) |
| `strategy_elements` | Current model: section, statement, status, confidence, source ids, `lastReviewedAt`, `recheckAfter` |
| `strategy_document_versions` | Snapshot of the model, rendered Markdown, score, change summary with provenance, run id |
| `strategy_evidence` | Source type and reference, claim, scrubbed excerpt, confidence, `observedAt`, `staleAfter` |
| `strategy_questions` | Text, why, affected element ids, format, options (JSON: label, consequence, evidence ids), insight (JSON: kind, takeaway, detail, concept, evidence ids), status (bench, live, answered, skipped, superseded), slot, score breakdown, run id |
| `strategy_answers` | Append-only decision log: question, chosen options, free text, confidence, answered at |
| `strategy_edits` | Owner's direct edits and section comments |
| `strategy_issues` | Criterion, severity, element ids, evidence ids, status, resolved by |
| `strategy_runs`, `strategy_run_steps` | Trigger, status, checkpoint, tool calls, reserved and spent |
| `strategy_agent_memory` | Lessons about asking, with support counts and expiry |
| `strategy_roleplay_themes` | Theme, counts, organisation count, window (from §5.3) |

**The strategy's text lives only in the database.** The repo, the wiki and PRs are public; none of them ever holds strategy content, answers or evidence.

## 12. The tab

- **Route and gating:** `/roadmap/strategy`, a Strategy tab in `RoadmapTopNav`. Gated by a Roadmap role.
- **Owner-only parts:** the question feed, editing, comments, Settings and the badge need the `STRATEGY_AGENT` toggle as well. That toggle is platform-only and Dark until launch.

| View | Who | What |
|---|---|---|
| Questions | Owner | The 10 cards in importance order, keyboard 1–N, optimistic answers, "superseded" toasts, Refresh |
| Strategy | Roadmap readers (read-only); owner (edit and comment) | The document with source chips per section, the score and its trend, open issues, "changed since you last looked", version history with diffs |
| Settings | Owner | Spending limit with the meter and forecast, model per role, cadences, pause |

**Components to reuse:**

- `ally-web/apps/ally-admin-dashboard/src/pages/PmAgent/QuestionCard.tsx`, extended to the format registry.
- `ally-web/apps/ally-admin-dashboard/src/components/builder/PrdDocPanel.tsx` and `DiffBlock.tsx`.
- The TipTap editor.
- The shared Markdown components.
- RTK Query endpoints with tag invalidation.

**Copy:** follow the Context Library and existing copy rules (e.g. "Spending limit").

## 13. Launch integration (last chunk)

- **Strategy readers:** `RoadmapStrategyContextService.renderForCopilot()` is replaced by a summary rendered from the agent's model. The Roadmap copilot and the PM agent then read the real strategy.
- **Old page:** the "Vision & strategy" settings page (`StrategyContextManager.tsx`) and its endpoints are removed. The `global_settings` row stays as history.
- **PM agent:** the `strategy_content` lane retires.
- **Roadmap strategy goals** are synced from bets and success measures:
  - A rename carries its stored impact scores (the foreign key has `ON UPDATE CASCADE`).
  - Adding or removing a goal is asked first, as a question.
  - Manual goal editing in Roadmap Settings is removed.
- **Switch-on:** the toggle goes Live for the owner, the concept card becomes Live, and a Product Manual proposal is filed.

## 14. Evals

**Simulated-founder eval** (fixtures under `evals/strategy-agent`):

- **Setup:** a set of fictional organisations, each with a hidden "true" strategy, fake source documents and fake analytics.
- **The simulated owner** is a model holding the hidden strategy. It answers cards and sometimes says "Not sure" or skips.
- **Measures:**
  - Questions to converge: the critic score passes and a judge model agrees with the hidden strategy.
  - Share of questions research could have answered: should be about 0.
  - Question-quality judge score.
  - Cost per run.
- **Rule:** every chunk from 05 on reports its effect on these numbers.

**Live metrics:**

- Answer, skip and "Not sure" rates.
- How much each answer changed the document.
- Issues resolved.
- The score trend.
- Cost per useful answer.

## 15. Chunks

| # | Chunk | Outcome |
|---|---|---|
| 01 | Foundations | Module, tables, toggle, settings, budget ledger; no model calls |
| 02 | Shared loop, sub-agents, durable runs | `ManualAgentCore` moved to `llm-agent`; `spawnResearcher`; steps survive a deploy |
| 03 | Tools and the fence | Every §5.1 tool, web search, Context Library use case, `analytics_ask` usage recording, fence tests |
| 04 | Simulated-founder eval harness | Fixtures, simulated owner, judges, baseline report (stub agent) |
| 05 | Discovery, model and writer | Discovery run → evidence → v0; versioned rendering with provenance; evolvable structure |
| 06 | Critic | Rubric, issues, score, contradiction detection, structure proposals |
| 07 | Question engine | Candidates, research pre-check, format registry, ranker, bench, fast and deep passes, answers, edits, comments |
| 08 | The tab | Questions, Strategy and Settings views, socket, badge |
| 09 | Keeping it current | Drift watch, re-checks, lessons, weekly digest |
| 10 | Roleplay themes | De-identification pipeline and security review |
| 11 | Launch integration | Replace Vision & strategy, sync roadmap goals, retire the PM lane, toggle Live |
| 12 | Target organisations | The owner's list of organisations Ally wants as clients: upload, segments, focus, web research for fit within a share of the limit (added 2026-12-04; `chunks/chunk-12.md`) |
| 19 | Learn from every question | Every card carries an insight the owner can learn from (added 2026-12-07; `chunks/chunk-19.md`) |

Evals (04) come before the agent's logic on purpose, as in Bug Hunter v2.

## 16. Risks and open questions

- **Anchoring:** options the agent writes can steer the owner. Mitigations: a contrarian option, free text, visible evidence, and an eval measuring how often the simulated owner's true answer was not among the options.
- **Context growth over months:** the model is always in context. Answers are summarised beyond the latest 50. Evidence is fetched on demand, never pasted whole.
- **Two analytics pipelines** (the Postgres tool path and the BigQuery UI agent) can disagree. The agent cites which one it used. Chunk 03 records whether it can use the BigQuery agent safely; that agent's write-capable `execute_sql` must be blocked.
- **The Context Library was not consulted** while this plan was made (no MCP access in that session). Chunk sessions must search it before decisions on labels, empty and failure states, thresholds and cadences.
