# PM Agent

An admin feature: an AI product manager that studies Ally's analytics, code, roadmap and strategy and
writes **cards** — each either one _recommendation_ or one _question_ — with at most N (default 5) waiting for a
person at once. **It proposes; it never builds.** Since 2026-12-02 every new recommendation is **filed to the product
roadmap automatically**, with no accept step: an opportunity authored by "Product Manager Agent", through the
roadmap's own create path and readiness gate, which lands in the Owners' review and is prioritised and built from
there (see "Filing to the roadmap"). Questions still wait in the agent's feed for an admin to answer. It learns from
the Owners' reviews and the roadmap, and never re-proposes what is on it. It replaces Analytics → Suggestions.

(Until 2026-11-17 an accepted card was compiled into a Builder session and built, merged and released
automatically. That chain was removed by migration `1982100000100`; the sections below that describe it are
marked legacy.)

Every idea it files lands in **review** (`reviewState = 'pending'`, shown Drafted, awaiting an Owner's review) and the
Roadmap Owners are told; nothing it files is accepted for planning until a person decides. Its rights follow the
**Roadmap role**, not only the `pm_agent` toggle (see "Who may do what"). How it relates to the Debrief PM agent is
in "Two agents, one queue".

Design record: plans/ai-product-manager.md (v3) in the parent ally-code workspace, outside this repo. This file is the **contract** between backend and
admin UI plus the operating notes. Ships **off** (`pm_agent_settings.enabled = false`); nothing is spent until an
admin turns it on.

## Principles (do not break)

- Deterministic code owns state, queue, budget, scheduling and **all DB writes**. LLM calls only analyse, inside
  bounded lanes (`maxSteps`, token cap, timeout), return **schema-validated** output through a forced tool call,
  and have **no write tools**. Unparseable output is discarded, never persisted.
- Every claim on a recommendation cites evidence items created **in the same run** (`pm_agent_evidence`).
- Content from learners, tenants, code comments or the web is untrusted data (fenced, never instructions).
  A card is filed to the roadmap, which is **published**: aggregate and anonymised only (no tenant names, user
  content, raw metrics with small groups, secrets).
- Budget is **reserve-before-spend**; cap-full runs exit before any paid call and cost nothing.
- Card state transitions are conditional updates (`UPDATE … WHERE status = :from`); 409 on a lost race.

## Enums

`PmCardKind`: `recommendation | question`
`PmCardCategory`: `ui_ux | product | architecture | code_health | infra | cost | strategy_content`
`PmCardStatus`: `draft | open | accepted_pending | queued | filed | roadmap_archived | released | needs_attention |
handed_off | rejected | feedback_closed | answered | skipped | expired | superseded | withdrawn`, plus the legacy Builder
statuses `designing | building | pr_open | merged | merged_not_released | failed` (never written since
`1982100000100`). A new recommendation is written `queued` (being filed; `decidedBy` null) → `filed` (on the
roadmap); one a person accepted from `open` (only cards written before 2026-12-02 could be) passes through
`accepted_pending` (10 s undo) first. From `filed` → `released` (its opportunity was released) or `roadmap_archived` (declined, closed, archived or removed
there; the Roadmap shows it as "Not pursuing"); `needs_attention` when filing stopped for a person. A stopped card
that a person dismisses becomes `withdrawn`: terminal, off the list, and **ignored by the dedupe gate**, so the agent
may propose the idea again. `expired`: an open card whose evidence is older than 14 days (see "Expiry").
`PmAgentState` (derived, for the UI): `disabled | idle | running | queue_full | budget_exhausted | paused`
`PmRiskLevel`: `low | medium | high`; `PmCardSize`: `S | M`

## Card payload (jsonb, versioned `schemaVersion: 1`, validated by class-validator + length limits)

Recommendation: `title` (≤12 words, imperative), `whyHeadline` (≤25 words, one cited number), `change[]` (≤3 bullets
≤15 words), `problem`, `plan` { `steps[]`, `files[]`, `acceptanceCriteria[]`, `testPlan[]`, `defaultsChosen[]` },
`size`, `risk`, `riskWhy`, `rollbackNote`, `impactMetric` { `name`, `direction` }, `alternativesDropped[]`,
`repos[]` (each one of `ally-be | ally-web | ally-ai | ally-ai-learn | ally-mobile`), `evidenceIds[]`, and
(required since 2026-11-17) **`opportunity`** { `description` (80–1000 chars, the roadmap entry itself, goal
first), `productGoal` (a roadmap product goal name), `effort` (`s | m | l | xl | xxl`) }.
Question: `title`, `askedBecause`, `usedFor`, `options[2..4]` { `label` ≤8 words, `consequence`, `suggested?` },
`scope` (`global|feature|tenant`).

## Who may do what

Every route is behind the `pm_agent` toggle, and then checked against the caller's **Roadmap role**
(`PmAgentAccessService`, which reads `RoadmapRoleService`), so removing someone's Roadmap access removes it here:

| Right     | Roadmap role  | Routes                                                                                                                      |
| --------- | ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Read      | any but None  | `GET` state, cards, tracking, runs, settings, memory, history, health                                                       |
| Review    | Idea or above | accept, undo, reject, reason, feedback, answer, skip, retry, file-anyway, dismiss, `POST /lessons/:id/confirm`              |
| Configure | Owner only    | `PATCH /settings` (budget, mandate, kill switch, queue cap, schedule), `POST /run`, memory edit/delete, `POST /lessons/run` |

Reviewing and configuring are separate rights: a Builder who may accept cards cannot raise the budget or switch the
agent off. `GET /v1/pm-agent/ideas/:code/card` is gated by the Roadmap alone (not the toggle): it returns the PM Agent
card behind an idea (`{ card: { id, title, status, createdAt, impact } | null }`), for the idea page's impact verdict.

**In the admin console** the PM Agent has no sidebar entry. It is **Suggested drafts**, a tab of the Roadmap
(`/roadmap/suggested`, with the open-card count on the tab; since recommendations are filed on creation, what
waits there is questions and stopped cards); the old `/pm-agent` address redirects there and keeps
its query (`?view=tracking`). The UI reads the same Roadmap role and hides what the role cannot do instead of
letting it answer 403: the decision buttons need Idea or above; Run now, the on/off switch, budget, mandate,
memory and lesson edits and the lessons job show for an Owner only.

## REST (all under `/v1/pm-agent`, `@RequireFeatureToggle(FeatureToggleKey.PM_AGENT)`)

| Method + path                              | Body / query                                                                                                                                                      | Returns                                                                                                                                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `GET /state`                               | –                                                                                                                                                                 | `{ agentState, stopReason?, settings, budget:{monthlyBudgetUsd,spentUsd,reservedUsd}, queue:{open,occupied,cap,needsYou}, lastRun?, nextRunAt?, autoBuildPaused:boolean }`                                           |
| `GET /cards`                               | `status?` (csv), `kind?`, `limit?`                                                                                                                                | `{ cards: Card[] }` ordered for review (needs-you, questions that unblock, then rank)                                                                                                                       |
| `GET /cards/:id`                           | –                                                                                                                                                                 | `Card` incl. `evidence: Evidence[]`, `events: CardEvent[]`                                                                                                                                                  |
| `POST /cards/:id/accept`                   | `{ versionHash? }` (`path` is ignored; legacy)                                                                                                                    | `Card` (status `accepted_pending`, `undoUntil` = now+10s; filed to the roadmap when the window closes). 422 for a card with no `opportunity`                                                                |
| `POST /cards/:id/undo`                     | –                                                                                                                                                                 | `Card` back to `open` (only while `accepted_pending` and before `undoUntil`; 409 otherwise)                                                                                                                 |
| `POST /cards/:id/reject`                   | `{ reason?: string, reasonChip?: 'not_priority'\|'already_planned'\|'wrong_idea'\|'too_risky'\|'other' }`                                                         | `Card` (`rejected`)                                                                                                                                                                                         |
| `POST /cards/:id/reason`                   | `{ reasonChip?, reason? }`                                                                                                                                        | `Card` (add/replace reason after a reject within 30 s)                                                                                                                                                      |
| `POST /cards/:id/feedback`                 | `{ text: string, chips?: string[], reviseNow?: boolean }`                                                                                                         | `Card` (`feedback_closed`; creates revision task)                                                                                                                                                           |
| `POST /cards/:id/answer`                   | `{ optionIndex?: number, customText?: string }`                                                                                                                   | `Card` (`answered`; writes a memory fact)                                                                                                                                                                   |
| `POST /cards/:id/skip`                     | –                                                                                                                                                                 | `Card` (`skipped`; same question not re-asked for 14 days)                                                                                                                                                  |
| `GET /tracking`                            | –                                                                                                                                                                 | `{ needsYou: Card[], inProgress: Card[], shipped: Card[], other: Card[] }` with `delivery:{status,prs:[{url,state,ciStatus,merged,releaseState,releaseTag}],costUsd}`                                       |
| `POST /cards/:id/retry`                    | –                                                                                                                                                                 | `Card` (needs_attention → queued; filing runs again from the top)                                                                                                                                           |
| `POST /cards/:id/file-anyway`              | –                                                                                                                                                                 | `Card` (only a card stopped as a roadmap duplicate: needs_attention → queued, skipping the duplicate check; 409 otherwise)                                                                                  |
| `POST /cards/:id/dismiss`                  | –                                                                                                                                                                 | `Card` (a stopped card becomes `withdrawn`: terminal, its filing cancelled, ignored by dedupe)                                                                                                              |
| `POST /run`                                | –                                                                                                                                                                 | `{ runId, started:boolean, reason?, retryAt? }` run now (respects kill switch, budget, queue cap; at most 3 manual runs per IST day, 30 minutes apart: `reason` `cooldown` or `daily_limit` with `retryAt`) |
| `GET /runs`                                | `limit?`                                                                                                                                                          | `{ runs: Run[] }` each with `stopReasonText` and a `funnel` (lanes → checks → critic → cards, the top drop reasons in plain words)                                                                          |     |
| `GET /settings` · `PATCH /settings`        | `enabled, monthlyBudgetUsd, queueCap(1..10), runHourIst(0..23), mandate, pauseAutoBuild, categoryWeights?` (`slackNotify` is accepted and ignored; see "Notices") | settings                                                                                                                                                                                                    |
|                                            | (`pauseAutoBuild`, `autoBuildPaused*` still read and saved for old clients; they do nothing since 2026-11-17)                                                     |                                                                                                                                                                                                             |
| `GET /memory`                              | –                                                                                                                                                                 | `{ facts: Fact[], lessons: Lesson[] }`                                                                                                                                                                      |
| `PATCH /memory/:id` · `DELETE /memory/:id` | `{ value?, active? }`                                                                                                                                             | fact                                                                                                                                                                                                        |
| `GET /history`                             | `limit?`                                                                                                                                                          | cards in `rejected/feedback_closed/answered/skipped/expired`                                                                                                                                                |
| `GET /health`                              | –                                                                                                                                                                 | `{ acceptRate7d, acceptRate30d, shippedRate, costPerAcceptedCardUsd, spendByLane, repeatedRejectionRate }`                                                                                                  |

`Card` = `{ id, kind, category, status, version, versionHash, title, payload, rank, evidenceFreshness, createdAt,
decidedAt?, decidedBy?, undoUntil?, needsYou?:{reason,actions[]}, delivery?, revisedFromCardId? }`.
Errors: 409 lost race / wrong state, 422 invalid body, 403 toggle off.
Realtime: gateway namespace `/pm-agent` emits `card.updated` `{ cardId }` and `state.updated`; the UI also polls
`GET /state` every 30 s as fallback.

## Run pipeline

`Scheduler (daily, redis lock) → RunGuard (enabled, budget reserve, free slots) → Lanes (analytics, ux_signals,
code_health, infra_cost, strategy_content, revisions) → candidates (≈3× free slots) → deterministic gate
(schema, size, evidence ids, repo/release constraints, secret/PII scrub) → dedupe (open/accepted/rejected cards,
roadmap, bug findings) → critic LLM (rubric) → ranker (impact × evidence ÷ effort, category diversity) →
Persister`. Revisions (pending feedback) run first. Questions appear when context is thin or a candidate is blocked
on missing knowledge.

## Filing to the roadmap

Every new recommendation with a roadmap entry is filed automatically (product decision 2026-12-02): the
Persister writes it `queued` with its `file_roadmap` outbox row (due now, `createdBy` 0 = `PM_PLATFORM_USER_ID`)
in the same transaction, and leaves `decidedBy` null. Migration `1992400000000-PmAgentAutoFileOpenCards` did the
same, once, for every recommendation still `open` at deploy. An `open` card a person accepts (Accept still exists
for one) → `accepted_pending` (10 s undo; its row is not due until `undoUntil`). Either way the outbox worker
(`PmAgentFilingService`, 30 s drain, advisory lock `(1982000, 1)`) takes it:

1. Claim (accepted cards only): `accepted_pending → queued`. Losing the claim means the card was undone; the row
   is cancelled. An auto-filed card is already `queued`.
2. Adopt: an opportunity already filed for the card (`source = 'pm_agent'`, `reporterContext.pmAgentCardId`)
   is recorded instead of filing again, so a crash between filing and recording never doubles a card.
3. Checks, each a stop for a person (`needs_attention` with the reason): the payload still meets the contract
   (a card with no `opportunity` cannot be filed); the product goal still exists. If `roadmapFiling.readiness` was
   graded against a different checklist than today's `ROADMAP_READINESS_CRITERIA` (or failed an item), the card is
   **re-graded now** (`PmAgentRegradeService`: one bounded call on the critic's model, fail-closed, metered as
   `pm_agent` so it counts toward the budget, no run-step trace). Met: the new grading is stored and filing goes on.
   Not met: the card stops naming the items it fails, for a person to withdraw. The model unavailable: the row is
   parked and retried. Accept and Retry both reach this, so a changed checklist no longer dead-ends an accepted card.
4. The roadmap's own duplicate detection (`RoadmapAiService.findDuplicates`: vector search, same-goal
   candidates, an LLM confirmation pass — what the filing drawer runs for a person; its spend is the roadmap's).
   A match stops the card with `roadmapFiling.duplicates`; `needsYou.actions` is `file_anyway | dismiss`.
   File anyway records `roadmapFiling.fileAnyway` and refiles without this check.
5. File: `RoadmapOpportunityService.create(acceptingAdmin or 0, { title: card.title, description, productGoal,
   effort, type: idea, readinessToken }, { source: pm_agent, enforceReadiness: true })`. The card's title is the
   idea's title, so no title call is made. The readiness token is minted
   (`RoadmapReadinessTokenService.issue`) for the critic's verdict stored on the card, which is the token
   service's model: sign the reading that was made, never re-grade on write. The roadmap's gate then checks it
   exactly as for a person's filing. → `filed`, `roadmapOpportunityId` set. A refusal from the roadmap is a
   stop; anything else is retried (5 min, up to 5 attempts, then a stop). The new idea is set to
   `reviewState = 'pending'` with `acceptedBy` = the accepting admin (0 for an auto-filed card, which the read
   model shows as no accepter), and the Owners get the same `submitted` notice a person's submit sends
   (`landAgentIdeaInReview`, shared with the Debrief PM agent).
6. Credit (accepted cards only): only now is the accept written to `pm_agent_outcomes` and the category's
   `accepted` stat. A card that dead-ends, is withdrawn or never files is never counted as a win. An auto-filed
   card is credited nothing here: nobody accepted it. Its decision is the Owner's review (see Reconcile).

The Roadmap shows the idea's author as **Product Manager Agent** (`PM_AGENT_AUTHOR_NAME`) with a PM Agent chip and
filter (`source=pm_agent`). `createdBy` stays the accepting admin for audit, and `acceptedBy` records them apart
from the author: the read model gives an agent-filed idea author id 0, so the accepter has no author powers, no
default watch and no "Wrote by me" entry, and the idea page names them as "Accepted by".

**Reconcile** (shared 5-min tick): a `filed` card follows its opportunity, **every** filed card, paged by id (it
used to read only the 200 most recently updated). `released` → card `released` (outcome `released`, lane stat
`shipped`, impact checks anchored to when the change went **live**: the latest live `item_releases.releasedAt`,
falling back to the Released click); declined, closed, `archived`, soft-deleted or gone → `roadmap_archived`
(outcome `roadmapArchived`). Anything else leaves it `filed`. For an auto-filed card (`decidedBy` null) the tick
also records the Owner's review as the card's decision, once (`recordDecisionIfAbsent`, then the category's
`accepted`/`rejected` stat): `reviewState = 'accepted'`, or the idea moved past review (planning, building, shipped)
→ `accepted`, decided by `reviewedBy` at `reviewedAt`; `declined` → `rejected`. Closed or removed while still
awaiting review records nothing.
`Card.delivery.roadmap` = `{ opportunityId, code, stage, shownStage, removed }`; `shownStage` is the stage the
Roadmap shows (`submitted | accepted | planning | building | shipped | declined | closed`), which the Tracking
stepper reads (Accepted, Drafted, Planning, Building, Released; Not pursuing replaces it) instead of the retired
`new`/`prioritised` stages. The same tick expires stale open cards.

### Expiry

An `open` card whose evidence is older than 14 days (`pm_agent_cards.evidenceFreshness`, else its age) expires
(`expired`, event `expired`): it moves to History and frees its queue slot, so an ignored queue does not stall
every daily run with `queue_full`, and a weeks-old card is not filed on old evidence.

### Notices

Replaces the "Notify in Slack" setting, which saved a flag nothing read (the column stays; it is no longer read or
written, and the UI toggle is gone). New **questions** after a run ("The PM Agent asked N questions for you to
answer"; new recommendations get the Roadmap's own `submitted` notice per idea instead), a card whose filing
stopped, and proposed lessons are delivered to the Roadmap **Owners** as Roadmap notices (`activity` kind, payload `source: 'pm_agent'`, `sourceKind`
`cards_waiting | card_stuck | lesson_proposed`, `message`), best effort. The Needs-you feed (Roadmap) reads them.

### Rejections stay rejected

Dedupe compares a candidate with **every** rejected card (not only the newest 500), on its title and rationale at
0.45 and on its drafted roadmap entry at 0.6, and lets it through only on evidence from a **source** the rejected
card did not cite: a different search string or date range from the same source is not new evidence. A near
duplicate of a `withdrawn` or `expired` card is allowed. The check is lexical (token overlap), not embeddings.

### Feedback always gets an answer

A revision refused as a duplicate, by the gate or by the critic, or that produced no card, writes a
`revision_dropped` event on the original card with the plain-words reason. A Revise now that cannot start
(`disabled`, `already_running`, `budget_exhausted`, `queue_full`) answers the feedback with `reviseNow:
{ started: false, message }` and writes `revise_not_started`; the feedback stays saved for the next run.

**Readiness at generation.** Every lane reads, in the cached shared block, the roadmap filing checklist
(`ROADMAP_READINESS_CRITERIA`, rendered from code), the live product goals, and a digest of what the roadmap
holds (newest 250 ideas, every stage). Gate 1 refuses an `opportunity.productGoal` that is not a roadmap goal.
Gate 2 compares against the whole roadmap (newest 3,000 opportunities, archived included) on the card text and,
at a stricter 0.75, on the drafted entry. The critic grades `opportunity.description` against each checklist
item in `roadmapReadiness`; any item not `true` fails the card (fail-closed), and a persisted card stores the
grading in `roadmapFiling.readiness`. Learning: `roadmap_archived` nets the accept to zero (+0.5 / −0.5) and
makes the card a negative exemplar; `released` counts as shipped.

## Accept → Builder (legacy, removed 2026-11-17)

Card → `accepted_pending` (10 s undo window; the outbox row is not due until `undoUntil`) → outbox worker:
`createSession` (userId = accepting admin, no tenantId, `requestedBy: 'pm_agent'`, `requestRef: cardId`) → file roadmap
item + `openSession` → `patchPrd` with the **deterministic compiled PRD** (template of the card's fields; anonymised) →
`updateSession({repos})` → `startDesign` → system auto-approves design → `startBuild`. Builder concurrency full →
`queued` (drain job retries). Status derives from `BuilderSession.status` + `builder_pull_requests`
(`getDeliveryState`). PM-agent sessions run with a **per-session autonomy override** (`auto`: merge + release) in
Builder's `considerAutoMerge` / `considerRelease`; other sessions keep their global settings. Controls: `pauseAutoBuild`
(stops _starting_ builds), circuit breaker (N consecutive failed builds or a failed release health check → auto-pause
until an admin resumes). Cards may only target repos with a release pipeline (not ally-mobile; not `libs/`-only).

## Learning (v1 scope)

Captured from day one: decisions, reason chips, decision latency, outcomes (release flags and, since the impact
checks, +14/+30 d metric read-outs). An accept is credited when the card is **filed**, not when it is clicked; an
auto-filed card's decision is the Owner's review of its idea, recorded by the reconcile. Used now: memory facts and rejection reasons (top-k retrieval per lane), exemplar bank
(nearest accepted-and-shipped / rejected cards as few-shot), per-category lane stats with exploration floor (≥15% of
slots, no category below a minimum share, min 8 decisions before weights move, time decay). Built since: the weekly
lessons job with its eval gate and the +14/+30 d impact checks (both below). Not built: critic calibration reports,
one-click revert, shadow mode.

## Two agents, one queue

Ally has two agents that propose work. They are kept apart on purpose, **split by what they read**, and they meet
in one place, the Roadmap's review queue (decided 2026-11-28).

|                 | PM Agent (this file)                                              | Debrief PM agent (`src/debrief`)                                                      |
| --------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Reads           | Platform data: analytics, UX signals, code health, cost, strategy | Debriefs: what learners and reviewers said and scored                                 |
| Default         | Off (`pm_agent_settings.enabled`)                                 | On (`pmAgentEnabled`)                                                                 |
| Output          | A card, then an idea on the Roadmap when an admin accepts it      | A change to the debrief (tested and shipped on its own ladder), or a hand-off         |
| Code / bug work | An idea in review                                                 | A hand-off: a person approves, then an idea in review (code) or a bug report (defect) |
| Who may approve | Idea role or above (accept); Owner configures                     | Builder or Owner role on the Roadmap                                                  |
| Budget          | `monthlyBudgetUsd` (default $100)                                 | The Debrief learning budget and `pmAgentRunCapUsd`, separate                          |
| Outcome loop    | +14/+30 d impact checks, weekly lessons                           | Canary, watch and undo on the debrief score                                           |

Both land in **review** (`reviewState = 'pending'`) with a visible source (`source = pm_agent | debrief`, a chip and
a "From" filter on the Roadmap) and the Owners are told. The Debrief agent searches the Roadmap (the roadmap's duplicate
detection) before a hand-off is written and again when it is approved, so it does not propose what the PM Agent or an
Owner already has. **Debrief hand-offs never start on their own**: the old automatic Builder start and its "owner of
record" are gone; the approver is the actor on the idea. They appear in the Debrief Autonomy panel's locked "Always
asks a person" list. Both agents stay separate rather than merged because their inputs, budgets and outcome loops
differ; revisit if they start proposing the same problems.

## Tables (migration `1982000000000-CreatePmAgent`)

`pm_agent_settings` (singleton), `pm_agent_runs`, `pm_agent_run_steps`, `pm_agent_cards`, `pm_agent_card_events`,
`pm_agent_evidence`, `pm_agent_memory`, `pm_agent_feedback`, `pm_agent_outbox`, `pm_agent_signals`,
`pm_agent_outcomes`, `pm_agent_lane_stats`. Migration `1990300000000-RoadmapAgentsFlowFixes` adds the `withdrawn` card status, `roadmap_opportunities.acceptedBy` and the `debrief` opportunity source. DB-level uniqueness on `outbox(cardId, action)` and
`pm_agent_cards.builderSessionId`; CHECK constraints on enums.

## Registry and prompts

Every model call has a row in `src/llm/constants/ai-task-registry.constants.ts` (CLAUDE.md rule). The filing-time
re-grade has no row of its own: it runs under the `pm-agent-critic` row (the critic's model and prompt code). Prompt codes:
`pm_agent_lane_<lane>` (six) and `pm_agent_critic`, under `src/prompts/pm_agent/`; registry ids
`pm-agent-lane-<lane>` and `pm-agent-critic`, all with usage label `pm_agent`. The ranker is deterministic code, so
there is no `pm_agent_ranker` prompt or row.

## Implementation notes (backend foundations, 2026-11-17)

> Superseded where it describes Accept → Builder, the auto-build pause, the circuit breaker, `plan.md` or the
> `paused` agent state: see "Filing to the roadmap". `agentState` is never `paused` any more.

Code: `src/pm-agent/` (module `PmAgentModule`). Per-table detail: `DATA_SCHEMA.md` §3.23.

Additive to the contract (nothing above was renamed or removed):

- `POST /cards/:id/accept` also takes an optional `versionHash`; when sent and it no longer matches, 409.
- `Card` also carries `reasonChip` and `reason` (needed by History and the reason toast).
- `GET /state` → `settings` additionally returns `autoBuildPaused`, `autoBuildPausedReason`,
  `autoBuildPausedAt`, `updatedAt`. `PATCH /settings` additionally takes `autoBuildPaused: false` to resume
  after the circuit breaker (`true` is refused: only the breaker pauses). Turning `pauseAutoBuild` off does
  NOT clear the breaker.
- `needsYou.actions` values are `retry | open_pr | dismiss` (Revert is a follow-up).
- `POST /run` answers `{ runId, started: true }` (the run continues in the background) or
  `{ runId: null, started: false, reason }` with `reason` one of `disabled`, `already_running`, `budget_exhausted`,
  `queue_full`.
- POST action routes answer **200** (not Nest's default 201).
- `GET /cards` with no `status` returns `open` plus needs-you cards not dismissed. `GET /memory` returns all
  facts/lessons (active and inactive), newest first.

Behaviour worth knowing:

- `agentState` precedence: `disabled > running > budget_exhausted > queue_full > paused > idle`; `paused` means
  auto-build is paused (`pauseAutoBuild` or the breaker) — cards are still generated.
- Budget spent = `llm_usage` rows with task `pm_agent` or `pm_agent_*` since 00:00 IST on the 1st, priced at
  read time with the shared pricing table (an unpriced model at a conservative $5/$25 per 1M, never $0). This covers
  lanes, the critic, the lessons job and the filing-time re-grade. The roadmap's own duplicate check at filing is a
  Roadmap call under its own task and is **not** in this figure; `reservedUsd` = open reservations of `running` runs.
- Accept → Builder runs in the outbox worker (30 s drain, advisory lock `(1982000, 1)`, row leases). Steps:
  `create_session → file_roadmap → patch_prd → set_repos → start_design → await_design → start_build`.
  The roadmap item is linked to the PM Agent's session **before** `RoadmapBuilderService.openSession` (which
  would otherwise create its own session without the requester/override); roadmap filing is best-effort and
  uses the first product goal. The design is auto-approved as user 0 (the platform) unless it has open
  decisions. Builder full / switched off / `pauseAutoBuild` / breaker → the row parks (`waiting`, 5 min) and
  the card stays `queued`/`designing`. Builder refusals (PRD review not passed, design failed) →
  `needs_attention` with Builder's reason; Retry resumes at the step it stopped.
- Status reconcile (shared 5-min tick) maps `BuilderSession.status` + `builder_pull_requests` rows; `failed` and
  `needs_attention` are re-read too, so a card recovers when Builder does.
- Circuit breaker: 3 consecutive failed builds (only transitions this tick won are counted) or a PR whose release
  is `unhealthy` → `autoBuildPaused`, one Slack message if `slackNotify`.
- Per-session autonomy override: `builder_sessions.autonomyOverride` (`auto` for `requestedBy = 'pm_agent'`).
  `BuilderPullRequestService.settingsForSession` applies it to **review, fix, approve, merge and release** (not
  only merge/release — without auto-review no review ever passes on the head, so nothing could merge). The global
  kill switch, CI green, review-passed-on-head, `mergeable_state = clean`, nothing actionable, and the release
  health hold are unchanged. An unreadable override falls back to the global settings.
- The `pm_agent` Builder requester's `turnEnded` deliberately does nothing (PM Agent sessions do not interview).
- Card payloads are validated by `validateCardPayload` (`dto/pm-card-payload.dto.ts`); unknown keys are rejected.
- Public-text scrubber: `util/scrub.util.ts` (tenant names from `tenants`, emails, phones, tokens/keys,
  internal hosts, URLs with query strings, UUIDs, IPs, long quotes); gate 1 drops any card it would change. (The
  compiled PRD / plan.md, `compile-plan`, was removed with Accept → Builder.)
- Not built: critic calibration, revert, shadow mode. (The lessons job and the impact read-outs were built after
  this note: see "Implementation notes (lessons)" and "(impact checks)".)

## Implementation notes (generation pipeline, 2026-11-17)

Code: `src/pm-agent/pipeline/` (orchestrator, model port, store), `lane/` (definitions, tool belt, runner),
`gate/` (deterministic + dedupe, critic, ranker), `learning/` (lane selection, memory/exemplar retrieval). No new
tables. `PmRunPipeline` is framework-free (ports: `PmLlmPort`, `PmToolbox`, `PmPipelineStore`); `PmAgentRunService`
wires it to Nest and provides `PM_AGENT_RUN_TRIGGER`.

Run order: RunGuard → revisions → lane selection (+ degradation) → lanes → gate 1 → gate 2 → critic → ranker →
Persister.

- **RunGuard** (`PmRunPipeline.start`): `enabled` → no `running` row → free slots (`queueCap` − occupancy:
  `open | accepted_pending | queued` cards plus the agent's ideas still `reviewState = 'pending'` on the Roadmap,
  `PmAgentCardRepository.countQueueOccupancy`; the same count is used at every cap check, so unreviewed agent
  ideas keep limiting what lands on the board) → run cap = min(monthly − (spent + open reservations), monthly ÷ 20). A cap under $0.02 is
  `budget_exhausted` and nothing is called. Skips are recorded as `skipped` runs with `stopReason`
  (`disabled` only for manual runs, `queue_full`, `budget`); `already_running` records nothing. The run row's
  `reservedUsd` is its cap (counted in `GET /state` while it runs); `spentUsd` is updated after every lane.
- **Stop reasons** on a finished run: `queue_full` (slots filled), `budget`, `timeout` (20 min run clock),
  `no_candidates`, `error` (run `failed`), `abandoned` (a `running` row older than 30 min — a live run ends within ~23.5 — failed by the scheduler's next tick);
  `null` when it ran normally with slots left.
- **Scheduler** (`PmAgentRunSchedulerService`): a 10-minute tick under advisory lock `(1982000, 2)` runs once per IST
  date when the IST hour ≥ `runHourIst` and no `scheduled` run (or skip) exists for the date. Run now is
  `trigger=manual`; Revise now is `trigger=revision`, the revisions lane only, for that feedback row.
- **Budget** (`src/pm-agent/util/run-ledger.ts`; spent = `PmAgentBudgetService`, which prices a model the pricing
  table does not know at $5/$25 per 1M tokens, the same rate a run reserves at, instead of $0): every model pass reserves its worst case (prompt chars ÷ 3 + tool overhead at the
  input rate, `maxTokens` at the output rate; unknown models at $5/$25 per 1M) before calling, then settles to the
  actual. Caps (`PM_PIPELINE` in `constants/pm-agent-pipeline.constants.ts` is the source of truth): run; the
  critic's 20% held back from lanes; per lane (max(1/n, 50%) of the lane budget); per call 12,000 output tokens
  (lane pass and critic; 16,000 on the final submit pass); 10 passes per lane; 2 candidates per lane; 90 s per call;
  8 min per lane (lanes run in parallel); 20 min per run. Degradation is decided
  before spending (`src/pm-agent/pipeline/pm-degrade.ts`): drop lowest-weight lanes → FAST-tier model → half the candidates → stop.
- **Models** (`src/pm-agent/pipeline/pm-agent-llm.service.ts`): the prompt row's model in Skills Store, else the REASONING tier; a
  provider with no key here uses the tier model; a failing call (401/403/404/408/429/5xx, socket) retries once on the
  tier model over OpenAI. Each call writes one `llm_usage` row (task `pm_agent`, metadata `runId`, `lane`,
  `promptCode`) and one `pm_agent_run_steps` row (prompt version pinned, tool calls, cost, reservation, outcome).
  Shared context (mandate, Vision & strategy page, product map) is one `cache: true` system block.
- **Lanes**: `analytics`, `ux_signals` (skipped when `pm_agent_signals` has nothing from the last 45 days),
  `code_health`, `infra_cost`, `strategy_content`, `revisions`. Each = its prompt + an allow-list of read-only tools
  (`src/pm-agent/lane/pm-lane-definitions.ts`). Tools: `analytics_section` (the 15 AnalyticsModule aggregates, compacted),
  `ux_signals_list` (`pm_agent_signals` only — UX Signals internals are not imported; also returns any older `source = security_audit` rows; none are written now), `dead_code_list` (code_health lane only; `pm_agent_signals` rows with `source = 'dead_code'`, see below), `llm_usage_summary`,
  `ai_task_registry`, `product_goals`, and the roadmap copilot's read tools (roadmap, interviews, Bug Hunter findings,
  docs, GitHub code, wiki) resolved lazily from `RoadmapCopilotToolsService`. Left out: `analytics_ask` (a second
  billed agent), Context Library principles (attributed to the copilot), the AWS logs proxy (`LogsService` is not
  exported for this). Every tool call records `pm_agent_evidence` rows as it fetches; results are fenced as
  `<tool_data … trust="untrusted-data">` with tag-like sequences neutralised. A tool outside the allow-list is
  refused without running.
- **Lane output**: one `submit_candidates` call (it is the only tool on the final pass; current Claude models reject
  a forced `tool_choice`). Each candidate is validated by `validateCardPayload` plus "every evidence id was returned
  in this run"; invalid ones are sent back once (valid ones kept), then discarded. Cut-off (`max_tokens`) passes are
  ignored. Revisions: one successor per pending feedback row, category forced to the original's, `revisedFromCardId`
  set; feedback goes `pending → in_progress → done` (with `successorCardId`), back to `pending` only when the lane
  could not run (budget, provider, clock), `cancelled` after 14 days.
- **Gate 1** (`src/pm-agent/gate/pm-gate.ts`): payload contract, evidence from this run, repos with a release pipeline, not
  `libs/`-only, no `ally-mobile`; any string the public-repo scrubber would change fails the candidate (dropped, not
  edited); instruction-shaped text fails. Skipped question keys are suppressed for 14 days.
- **Gate 2**: token-Jaccard / containment / trigram similarity ≥ 0.6 against cards (open, accepted, in progress,
  shipped, answered; newest 500), roadmap opportunities (every stage, newest 3,000), open Bug Hunter findings, and
  within the batch. Rejected cards are checked separately and in full (see "Rejections stay rejected"). A
  revision never matches its own original.
- **Gate 3 (critic)**: one `pm_agent_critic` call over the best 12, rubric `grounded, scoped, no_open_decisions,
sensible_defaults, consistent_with_memory_and_strategy, buildable, honest_risk`, answered via `submit_verdicts`.
  Fail-closed: no verdict, budget or provider failure → nothing passes. A `missingKnowledge` verdict becomes a
  question candidate (layers 1–2 again).
- **Ranker** (`src/pm-agent/gate/pm-ranker.ts`): impact (category weight × risk × named metric) × evidence strength (sources,
  items, age) ÷ effort (S 1, M 1.6); greedy with diversity (each card already chosen in a category halves the next;
  no category above 60% of slots) and a question cap (⌊slots ÷ 3⌋, min 1, once memory holds ≥ 10 active facts).
- **Persister** (`PmAgentPipelineStore.persistCard`, the only card writer): one transaction under advisory xact lock
  `(1982000, 3)`: skip if the version hash exists in this run or among `open | accepted_pending | queued` cards;
  stop at the cap (occupancy, counted in the transaction); insert the card (`queued` for a recommendation with a
  roadmap entry, plus its outbox row; else `open`; `openedAt`, `versionHash`, `questionKey`, `rank`,
  `evidenceFreshness`, version = original + 1 for a revision) and a `created` event whose `detail.lane` is what lane
  learning reads (`detail.autoFiled` for a filed one); mark cited UX and dead-code signals `used`.
  Then `card.updated`/`state.updated`.
- **Learning**: each run recomputes per-category and per-lane scores from `pm_agent_outcomes` (180-day lookback,
  30-day half-life; accepted = +1, shipped +1.5, failed/reverted/rejected = −1, feedback = +0.25/−0.75; questions
  excluded) into `pm_agent_lane_stats.decayedScore`, and bumps `shown` per category and lane when a card is created
  (the card service already bumps accepted/rejected/feedback per category). Lane selection: lanes whose categories
  are all weighted 0 never run; a lane absent from the last 10 runs is forced in; ≥ 15% of slots (≥ 1) explore
  uniformly; the rest by a Thompson-style draw (only after 8 decisions) × mandate weight × a coverage boost.
  Memory: top 8 active facts per lane by keyword relevance (answers/manual boosted). Exemplars: 2 nearest
  shipped-and-merged and 2 nearest rejected/reverted cards by text similarity, fenced as data.

## Contract addendum: impact checks and weekly lessons (v1.1)

### Impact checks (+14 / +30 days)

- A recommendation payload gains an optional `metricRef` (schemaVersion stays 1; additive): `{ source: <catalog key>, params?: object, unit?: 'percent'|'count'|'ms'|'usd'|'ratio', betterWhen: 'up'|'down' }`. `source` must be a key of the **measurable-metric catalog** (`src/pm-agent/impact/metric-catalog.ts`): a closed allow-list of read-only Analytics services / aggregates that can be read as one number for a window. Lanes are told the catalog and may pick one; a card without a valid `metricRef` is shown as "impact not measurable". `impactMetric { name, direction }` stays as the human label.
- When a card's delivery reaches `released` (reconcile job), the baseline is captured (the metric read over the 14 days **before** release), stored in `pm_agent_outcomes` (new migration adds columns / rows kind `impact`), and two reads are scheduled at release + 14 d and + 30 d (each read covers the 14 days ending then). A daily job performs due reads; reads are metered (no LLM) and never throw into the pipeline.
- Verdict per read: `improved | flat | worse` using `betterWhen` and a minimum relative change (default 3%) plus a minimum-sample guard (`insufficient_data` if the window has too little volume); `not_measurable` / `unavailable` are terminal statuses.
- `Card.delivery.impact` (in `GET /tracking`, `GET /cards/:id`): `{ metricName, direction, unit?, baseline?: number, checks: [{ day: 14|30, status: 'pending'|'measured'|'insufficient_data'|'unavailable', value?: number, readAt?: string, dueAt: string, verdict?: 'improved'|'flat'|'worse' }], summary?: string }` where `summary` is plain text like `Next-day return: 38% to 44% (improved)`; absent when no `metricRef`.
- Learning: a measured `improved` read at +14 d marks the exemplar positive-effective and `worse` marks it a negative exemplar; verdicts do **not** move category or lane scores (observational only, since 2026-11-28); `flat`/`insufficient_data` are 0.
- `GET /health` adds `impactMeasuredCount`, `impactImprovedRate`.

### Weekly lessons

- Lessons are `pm_agent_memory` rows with `kind='lesson'` (no new table). Shape returned in `GET /memory` → `lessons: Lesson[]`: `{ id, text, scope: 'global'|'category'|'lane', category?, status: 'proposed'|'active'|'expired'|'removed', source: 'weekly_job'|'manual', supportCount, supportRatio, evidenceCardIds[], evalResult?: { passed: boolean, agreementBefore: number, agreementAfter: number, sampleSize: number }, requiresConfirm: boolean, createdAt, lastSupportedAt, expiresAt }`.
- A weekly job (daily scheduler tick on the configured weekday, advisory lock) reads the last 90 days of decisions + outcomes + reasons, asks a reflection prompt (`pm_agent_lessons`) for candidate lessons, validates each against the data in code (minimum 5 supporting decisions and ≥ 75% consistency, else dropped), and runs the **eval gate**: replay the critic over up to 20 past decided cards with the lesson added to its rubric and require agreement with the admin's real decisions not to decrease (reserve-before-spend, counts toward the budget; a budget shortfall leaves the lesson `proposed`, never active). Lessons that pass auto-activate **unless** `requiresConfirm` (any lesson that forbids or de-prioritises a whole category, changes the mandate, or concerns risk/size limits): those stay `proposed` until an admin confirms.
- Active lessons are injected (fenced as guidance, never instructions) into lane prompts via memory top-k and into the critic rubric context. A lesson expires (`expired`) 60 days after `lastSupportedAt` unless re-supported by the next weekly run.
- Endpoints (same base): `POST /lessons/:id/confirm` (proposed → active, 409 otherwise), `PATCH /memory/:id` `{ value?, active? }` (existing; editing a lesson's text re-marks `source:'manual'`, keeps it active), `DELETE /memory/:id` (existing → `removed`), `POST /lessons/run` (run the weekly job now; returns `{ started, reason? }`; respects kill switch/budget). Settings gains `lessonsEnabled` (default true) and `lessonsWeekday` (0–6, default 1 = Monday).
- `GET /health` adds `activeLessons`, `proposedLessons`, `lessonAgreementDelta`.

## Implementation notes (impact checks, 2026-11-17)

Code: `src/pm-agent/impact/` — `metric-catalog.ts` (the catalog, `metricRef` validation, `readMetric`),
`impact-verdict.ts` (windows, verdict, formatting, tunables `PM_IMPACT`), `pm-agent-impact.service.ts`,
`pm-agent-impact.scheduler.ts`, `pm-impact.store.ts`, `pm-metric-sources.service.ts`. Migration
`1982000000500-PmAgentImpactOutcomes`; table detail in `DATA_SCHEMA.md` §3.23. No model call anywhere, so no
AI task registry row.

- **Catalog** (closed; platform-wide, never a tenantId; each a windowed summary figure of an existing
  AnalyticsModule service): `roleplay_completion_rate` (%, completion rate), `returning_user_rate` (%, overview
  retention), `active_users`, `simulations_completed` (counts, overview), `roleplay_median_quality` (median judge
  composite, score distribution), `learner_avg_rating` (1–5), `coaching_share_rate` (%, coaching loop),
  `scribe_sessions` (count), `voice_latency_p95_ms` (ms, better down), `llm_cost_usd` (`params.task` optional) and
  `llm_cost_per_call_usd` (`params.task` required, an `LlmTask` value), both from `llm_usage` priced with the shared
  table. Left out: activation rate and the six all-time sections (the window does not move them). Each entry has a
  `minSample` (10–200) on the volume behind the number.
- **`metricRef`**: validated by `validateCardPayload` (so gate layer 1 and the lane repair pass reject an unknown
  source, unknown/missing params, a unit other than the entry's, or a bad `betterWhen`). The lanes see the catalog
  as a code-appended context block (not a template variable), and the lane `.txt` defaults gained one rule line.
  `plan.md` / the PRD state the measured metric ("Measured after release: …") or "Not automatically measured".
- **Rows**: at the reconcile transition to `released`, `onReleased` inserts (insert-if-missing on UNIQUE
  (`cardId`,`kind`,`day`), so a second call is a no-op) day 0 / 14 / 30 `impact` rows and reads the baseline at
  once. Release time = when the change went live: the latest live `item_releases.releasedAt` of the idea, else the Released
  click, else now (a late click no longer puts post-launch data in the baseline). Windows are whole UTC
  days, both ends inclusive: baseline = the 14 days before the release day; +d = the 14 days ending on release
  day + d, due at the start of the next day (so the release day itself is in no window). A card whose
  `metricRef` no longer validates gets `not_measurable` rows; a card without one gets none.
- **Daily job** (`PmAgentImpactScheduler`, 04:00 IST, advisory lock `(1982000, 5)`, one pass of ≤ 200 due rows,
  runs even when the agent is off — it spends nothing): baseline before checks; a check waits while its baseline
  is `pending` and becomes `unavailable` when the baseline is terminal. A failed or timed-out read (60 s) stays
  `pending` with `attempts`/`lastError` and is retried the next day; the third failure is terminal `unavailable`.
  Verdict: `insufficient_data` when either side has no value or is under the entry's `minSample` (the value is
  still stored); else |relative change| < 3% → `flat`, otherwise `improved`/`worse` by `betterWhen` (exactly 3%
  counts; a zero baseline judges by sign). Each read emits `card.updated` and mirrors the value onto the
  decision row's `baselineValue`/`value14d`/`value30d`.
- **API**: `delivery.impact` is added by the presenter wherever a card is presented with a delivery (so also
  `GET /cards`), exactly the contract shape; `not_measurable` rows are presented as `unavailable`; `baseline` is
  present once the baseline read has a value; `summary` comes from the latest read check with a value
  (`… (not enough data)` for `insufficient_data`) and is absent before that. A measurable card not yet released
  has `checks: []`. `GET /health` adds `impactMeasuredCount` (measured +14 d checks) and `impactImprovedRate`
  (improved ÷ measured, null at 0).
- **Learning**: `PmOutcomeRow.impactVerdict` = the measured +14 d verdict. Verdicts are **observational**: the
  metrics are platform-wide, so a verdict says what the platform did, not what this card did, and it no longer moves
  lane or category scores (it did until 2026-11-28). Exemplars still read it: positive requires merged AND not
  worse; worse makes it a negative exemplar. The idea page shows the verdict (`GET /ideas/:code/card`). **Anything reading decisions from `pm_agent_outcomes` must filter
  `kind = 'decision'`** (the pipeline store does).

## Implementation notes (lessons, 2026-11-17)

Code: `src/pm-agent/lessons/` (job `pm-lessons-job.ts`, framework-free behind `PmLessonsStore` and `PmLlmPort`;
deterministic checks `pm-lesson-data.ts`; eval gate `pm-lesson-eval.ts`; prompt injection `pm-lessons-context.ts`;
admin patches and the `Lesson` shape `pm-lesson-admin.ts`; Nest wiring `pm-lessons.service.ts`,
`pm-lessons.controller.ts`, `pm-lessons.store.ts`). Migration `1982000000600-AddPmAgentLessons` adds lesson-only
columns to `pm_agent_memory`, widens its `scope` (`category`, `lane`) and `source` (`weekly_job`) CHECKs, and adds
`lessonsEnabled`, `lessonsWeekday`, `lessonsLastRunDate`, `lessonsLastRun` to the settings. Prompt
`pm_agent_lessons` (`src/prompts/pm_agent/lessons.txt`), registry row `pm-agent-lessons`.

- **Schedule**: `PmAgentLessonsScheduler` ticks on the run scheduler's 10-minute cadence (its own cron, not the run
  tick) and runs once per IST date when the IST weekday is `lessonsWeekday` and the IST hour ≥ `runHourIst`, while
  `enabled && lessonsEnabled`. The date is claimed (`lessonsLastRunDate`, conditional update) before the job runs, so a
  budget-skipped or failed week is not retried every tick. One job at a time: advisory lock `(1982000, 6)` on a
  dedicated connection, for scheduled and manual runs alike. `POST /lessons/run` answers `{ started: true }` (the job
  continues in the background, then `state.updated`) or `{ started: false, reason }` with `reason` one of
  `disabled`, `lessons_disabled`, `already_running`, `budget_exhausted`. The last job's counts land in
  `pm_agent_settings.lessonsLastRun` (not exposed in the API yet).
- **Budget**: the job cap is the run-cap formula (min(month left, monthly ÷ 20)); under $0.02 → `budget_exhausted`
  with no call. A ledger holds 60% of the cap back for the eval gate; every call reserves its worst case first
  (`PmAgentLlmService`), writes `llm_usage` (task `pm_agent`, metadata `lane: 'lessons'`), and writes **no**
  `pm_agent_run_steps` row (`noTrace`): the job has no `pm_agent_runs` row and must not take the card run's
  one-running slot. Consequence: lessons spend is in the month's budget and `GET /state` spend, but not in
  `GET /health` `spendByLane`, and a card run started while the job runs does not see the job's open reservation.
- **Data pack**: last 90 days of `pm_agent_outcomes` joined to cards, recommendations accepted / handed off /
  rejected / feedback only (questions excluded). Each card is `c1…cN` with category, lane, size, risk, ≤ 6 scrubbed
  title words, decision, reason **chip** (never the free-text reason), feedback chips, outcome flags and an impact
  verdict when the impact checks recorded one (any `*verdict*` field in the outcome row; +14 d preferred; tolerated
  absent). Fenced as `<tool_data … trust="untrusted-data">`, neutralised. Fewer than 5 eligible decisions →
  `not_enough_decisions`, no call.
- **Reflection** (`submit_lessons`, only tool, 3,000 output tokens): each lesson is `{ text, expects: accept|reject,
predicate: { categories?, lanes?, sizes?, risks?, words? }, citedRefs? }`. Unknown fields (a model-declared
  `requiresConfirm`, say), instruction-shaped text, markup, anything the public scrubber would change and empty
  predicates fail; one repair pass for the failures (valid ones kept), then discarded.
- **Validation in code**: support is recomputed from the rows matching the predicate — supporting = accepted and not
  build-failed / reverted / impact `worse` (for `accept`), or rejected / feedback / accepted-but-went-wrong (for
  `reject`). Kept only with ≥ 5 supporting and ≥ 75% of the matching rows. Scope is derived (one category →
  `category`, one lane → `lane`, else `global`). Dedupe (text similarity ≥ 0.6 or the same predicate signature): a
  fact → dropped; a `removed` lesson → dropped (an admin's removal sticks); an `active`/`proposed` lesson →
  **re-supported** in place (`lastSupportedAt`, support, evidence, `expiresAt` = +60 d; no re-eval); an `expired` one is
  re-evaluated and revived in place. `requiresConfirm` is a keyword + category check: sizes/risks in the predicate,
  risk/size or mandate/strategy/priority words in the text, a `reject` lesson that narrows only by category/lane, or
  forbidding words with a whole-category scope or a category name in the text.
- **Eval gate**: the real critic (its prompt, model and fail-closed parsing) is replayed over up to 20 past decided
  recommendations (≤ 10 accepted + ≤ 10 declined, topped up from the larger side) with their stored evidence: one
  baseline call with the current active lessons, then one call per candidate with it added. Agreement = critic pass
  ⇔ the admin accepted (a missing verdict is a fail). Passed = `after ≥ before` with `sampleSize ≥ 8`. Fewer than 8
  replayable cards, a critic failure, or no budget → no `evalResult` → `proposed`. Pass + not `requiresConfirm` →
  `active`; pass + `requiresConfirm` → `proposed`; fail → nothing stored.
- **Expiry**: at the end of every job (also a skipped one), `weekly_job` lessons that are `active`/`proposed` and
  not re-supported for 60 days → `expired`. Lessons an admin edited (`source: manual`) never expire.
- **Use**: `isActiveLesson` (status `active`, `active`, unexpired). Lanes get global lessons plus those scoped to the
  lane or one of its categories (scoped first, then support × consistency), the critic gets all active ones; at most 8
  per prompt, fenced as `<memory kind="lesson">` under a header that says the rules, rubric and hard limits win. The
  deterministic gates never read lessons.
- **Admin actions** (no card exists, so the audit is the row's `lessonEvents` jsonb, not `pm_agent_card_events`):
  `POST /lessons/:id/confirm` is a conditional `proposed → active` (409 otherwise, 404 unknown; `expiresAt` = +60 d).
  `PATCH /memory/:id` on a lesson: `value` → `source: manual`, `active`, no expiry (409 on a `removed` lesson unless
  `active: true` is sent too); `active: false` → `removed`; `active: true` → `active`. `DELETE /memory/:id` on a lesson
  → `removed` (soft). Every change emits `state.updated`. PATCH/DELETE on a lesson answer the `Lesson` shape.
- **Settings**: `lessonsEnabled`, `lessonsWeekday` (whole number 0–6) in `GET`/`PATCH /settings` (and `GET /state`).
- **Health**: `activeLessons`, `proposedLessons`, `lessonAgreementDelta` (mean `agreementAfter − agreementBefore` over
  active lessons with an eval, 3 dp; null when none).

## Dead-code signals (code_health lane)

The weekly `Dead code` workflow (`.github/workflows/dead-code.yml`, `scripts/dead_code.py --publish`) scans the Python
repos (vulture) and the TypeScript repos, `ally-be` and `ally-web` (knip), for unused code, groups the findings by module and posts them to `POST /v1/pm-agent/signals/dead-code`. That route is
`x-api-key` guarded (`ApiAuthGuard`, the platform `API_KEY`), in its own controller (`PmAgentDeadCodeController`), and only
stores evidence: one `pm_agent_signals` row per module (`source = 'dead_code'`, key = module path), counts and up to 40 items in `metrics`.
A module is one reviewable directory: `ally-be/src/<module>` for ally-be, a feature folder for ally-web, four path segments for the Python repos.
Each item line says how the finding was reached: `[knip: import graph]` (no file imports it) or `[vulture: name match]` (the name is never referenced); whole files list first. The tool tells the agent to verify by that method (search for who _imports_ a file, not for its exported name, since another file can export the same name) and returns `totalUnused` (the module total) apart from `itemsListed` (the items shown), fitted whole to `DEAD_CODE_LIMITS.SNAPSHOT_MAX_CHARS`, so a card can quote both and the critic can ground them.
Known limit: it is static analysis, so it cannot see dynamic dispatch (the knip configs list the entry points this codebase loads by glob or by name, but a new loader pattern shows up as false candidates); the lane's caller check is the safeguard.

- **A refresh** updates counts and `lastSeenAt`, never `status`: a module already used for a card, or dismissed, stays decided.
- **Cleaned-up code ages out**: the `dead_code_list` tool only returns `new` rows seen in the last 10 days
  (`DEAD_CODE_SIGNAL_FRESH_DAYS`), so a module that stops appearing disappears without anything deleting it.
- **The card is the PM Agent's call.** The `code_health` lane reads the module's callers first (static analysis finds
  candidates, not proof), proposes one module per card, and an admin accepting the card files the roadmap ticket the usual way.
  Nothing on this path files a ticket by itself. It does nothing while the PM Agent is off (`pm_agent_settings.enabled`).
- **Prompt.** The lane works from the tool's own description (check callers, one module per card). A sentence in the
  `pm_agent_lane_code_health` prompt pointing the lane at `dead_code_list` is an optional Skills Store edit (`prompts push`),
  not a Git change: live prompt text lives in the Skills Store, and CI refuses edits to the default `.txt` without a contract change.

## Security check notes

The weekly `security-audit.yml` workflow posts one service at a time to
`POST /api/v1/internal/pm-agent/signals/security-audit` (`x-api-key`, `PmSecuritySignalController`): the dependency
scan's critical, high and unrated `packages`, and the AI review's MEDIUM-or-higher `findings`. They become
`product_hub_notes` rows for the PRD engine, with `source = pm_agent` and no author. They are no longer written to
`pm_agent_signals`, so a weakness can't reach the Hub twice.

The `sourceRef` marks them, and tells the two kinds apart. The PRD engine relies on these words:

| `sourceRef` | What it is |
|---|---|
| `security_check:<service>:packages:<hash>` | Measured by a scanner. One note for all of a service's weak packages, each with version, advisory and whether a fix exists. |
| `security_check:<service>:code:<file hash>:<hash>` | An AI reviewer's judgement. One note per file, at most 10 a service a run, worst first. |

- **The same result adds nothing.** For code, "the same" is the file and its severities, not the wording: the model
  words one problem differently each week. So a new problem of equal severity that replaces another in the same file is
  not told apart until the next quarter.
- **A changed result replaces the older note**, which is withdrawn, unless a draft already cites it or a product owner
  moved it to the Roadmap. A service whose scan comes back clean has its package note withdrawn.
- **A half that failed is absent from the body**, and leaves the older notes alone. An empty `packages` means clean.
- **Still open next quarter, said again once**, because the Hub agent looks back 120 days.
- Notes from code are not withdrawn when a review doesn't mention them: it reads only a week's changes.
