# Roadmap notices and Needs you

One store feeds the Roadmap: `roadmap_notifications`, written only through
`RoadmapInboxService` (`src/product-planning/service/roadmap-inbox.service.ts`). The Roadmap UI,
the Needs you view and every badge read one API: `GET /v1/roadmap/notifications`.

## The one API

| Call | Answer | Read by |
|---|---|---|
| `GET /v1/roadmap/notifications` | The caller's inbox, one line per group (unchanged shape) | Nothing in the admin UI today; kept for any client that reads it |
| `GET /v1/roadmap/notifications?view=needs-you` | `{ count, items, agents, unread }` (`RoadmapNeedsYouService`) | The sidebar badge, the Queue top tab, the phone's bottom bar, the Needs you tab and its agent lines |
| `POST /v1/roadmap/notifications/read` | Marks notices read by id, group or all | Needs you's proposed-lesson line |
| `POST /v1/roadmap/items/:code/read` | Marks every notice about the idea read | Opening an idea |

- `items` are ideas that wait on the caller, each with a `whyHere` (rules in
  `RoadmapItemReadService.needsYouWhy`). `count` is one per idea plus one per agent line.
- `agents` is agent work that is not an idea yet, counted live from its own table so a line goes
  the moment the work is done: `suggestedDrafts` and `pmCardStuck` (PM Agent cards, Owners),
  `lessonsProposed` (the PM Agent's unread `lesson_proposed` notices, Owners), `debriefHandoff` and
  `debriefHandoffFailed` (Debrief hand-offs in `agent_lessons`, builders and Owners).

## Every hand-off has a next actor

| Moment | Who sees it | `whyHere` |
|---|---|---|
| Drafted, waiting for review | Owners | `awaitingReview` |
| Accepted, nobody started the plan | Owners (the author also gets `notice: planOffered`) | `decision: startPlanning` |
| Plan interview free (handed back, or freed after 7 idle days) | Owners | `notice: planHandedOver`, else `decision: continuePlanning` |
| Plan is ready, no builder | Owners | `decision: pickBuilder` |
| Builder assigned, work not started | The builder | `decision: startWork` |
| Builder agent decisions (design, merge, budget, unblock) | The builder, or the planner while unassigned | `decision: approveDesign` / `merge` / `budget` / `unblock` / `startBuild` |
| Live in production, not marked Released | The builder (Owners while unassigned) | `decision: markReleased` |
| Released, outcome check due | The builder (Owners while unassigned) | `decision: recordOutcome` |
| Agent question, answers to settle, @mention, plan ready to read | As before | `agentQuestion`, `settleAnswer`, `mention`, `notice` |
| A decline stopped your work (shown even on a Not pursuing idea) | The builder | `alert: workStopped` |
| An idea you build was reopened | The builder | `alert: reopened` |
| An Owner took over your plan | The former holder | `alert: planTakenOver` |
| The planning agent did not run your turn (failure or ceiling, US-24) | Whoever sent it | `alert: agentStopped` |

`alert` is a kind of its own so a deployed admin bundle that does not know it shows nothing for it.
Notices hold an idea in Needs you until the person opens it.

## Who writes what

| Writer | Writes | Notes |
|---|---|---|
| Review decisions (accept, decline, reopen) | `accepted` / `declined` (reopen = `accepted` with `payload.reopened`) | Held in `roadmap_held_notices` and sent by a one-minute sweep after the undo window (`REVIEW_NOTICE_DELAY_MS`), only if the decision still stands. No in-process timer. The builder's own decline copy carries `payload.toBuilder` |
| Plan takeover | `activity` with `payload.sourceKind = plan_taken_over`, to the former holder | |
| Failed or refused plan turns | `activity` with `payload.sourceKind = turn_not_run`, to the sender | Beside the transcript note |
| PM Agent (`PmAgentNoticeService`) | `activity` with `payload.source = pm_agent` (`cards_waiting`, `card_stuck`, `lesson_proposed`), to Owners | Replaced the Slack toggle |
| `PlanNotificationService` | Maps plan notices onto Roadmap kinds | Writes `roadmap_notifications` only. `plan_notifications` is no longer written; nothing has read it since My ideas went |
| `BuilderNotificationService` | Dual-writes Builder alerts into `roadmap_notifications` | `builder_notifications` stays: the Builder agent's own bell reads `/v1/builder/notifications` |

The platform-wide `/v1/notifications` feed is not a Roadmap store; Roadmap code does not read it.
