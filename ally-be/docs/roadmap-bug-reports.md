# Roadmap bug reports: how a bug relates to the idea lifecycle

A bug report and an idea both live in `roadmap_opportunities`, but they are not the same thing and
they do not walk the same stages. This page says how they relate, what happens to a report from the
moment someone files it, and what the reporter can see.

Code: `ally-be/src/product-opportunities/service/roadmap-opportunity.service.ts` (`createBugReport`),
`ally-be/src/product-opportunities/service/roadmap-bug-intake.service.ts` (retry and the reporter's list),
`ally-be/src/product-opportunities/util/bug-report-status.util.ts` (the reporter's status words),
`ally-be/src/bug-hunter-approvals/service/bug-hunter-board.service.ts` (`enqueueReported`).

## 1. A bug is its own track

An idea goes Rough idea, Drafted, Planning, Planned, Building, Released (or Not pursuing). A bug does
not. It is filed as a `bug`-type row so it has a code, an author and a place in search, then it is
**queued in Bug Hunter** (`bughunter.bugs`, `source = 'reported'`), and Bug Hunter's own lifecycle
(backlog, queued, running, needs you, PR open, merged, released, done) decides what happens to it.
Bug rows are kept off the idea board and the Queue; Bug Hunter's board is where staff triage them.

Whether a bug report also arrives as a pending, Awaiting-review item for an Owner is a separate
change (the "every door lands in review" work), not described here.

## 2. From the button to the queue

1. `POST /v1/product-roadmap/bug-reports` (any signed-in user: the admin "Report a bug" button and the
   consumer apps' "Report a problem" share it) saves the report as a `bug` row. The reporter's user id
   is the row's `createdBy`.
2. It is then inserted into Bug Hunter's queue, with the reporter's id in the queue row's payload
   (`reporterUserId`). The insert is idempotent on its signal key (`reported:<idea id>`), so it can be
   tried any number of times without queuing a report twice.
3. When the queue has it, `roadmap_opportunities."bugHunterQueuedAt"` is stamped. The response says so
   (`queued: true`), and the toast tells the truth: queued, or "saved, on its way".

## 3. A failed intake is retried, not lost

The queue insert used to be best-effort and silent: if Bug Hunter's schema was missing or the insert
failed, the report sat on the roadmap row and nothing ever tried again.

Now a failed insert is logged at **error** level, the report stays marked as not queued
(`bugHunterQueuedAt IS NULL`), and an hourly sweep (`roadmap-bug-intake-retry`) re-queues every bug
report that is more than five minutes old, less than fourteen days old and still unqueued. A sweep that
cannot queue something logs an error with the count, so a stuck queue is seen. Reports filed before
the column existed were backfilled to their own creation time, so the sweep never replays history.

## 4. What the reporter sees

`GET /v1/product-roadmap/bug-reports/mine` lists the caller's own reports, newest first, each with one
plain status (`bug-report-status.util.ts`). Bug Hunter's internal states are translated, never shown
raw:

| The reporter sees  | When                                            |
| ------------------ | ----------------------------------------------- |
| Received           | not in the queue yet, or waiting in the backlog |
| Being investigated | queued or running                               |
| With the team      | needs a person, or a fix attempt failed         |
| Fix in review      | a fix is open for review                        |
| Fixed              | merged, waiting for its release                 |
| Fixed and live     | released                                        |
| Closed (and why)   | not a bug, already reported, won't be fixed     |

In the admin dashboard the toast offers "See status", which opens **Your bug reports**. Nothing here
messages the reporter on a change: they look it up.

## 5. Related

- Idea quality, the draft readiness answer and what happens when the idea agent is down:
  [`roadmap-idea-quality.md`](roadmap-idea-quality.md).
- Bug Hunter v2 itself: `docs/bug-hunter/` at the repository root.
