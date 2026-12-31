# Ten questions a day, who may do what, and removing a strategy statement (12-30)

Branch `feat/product-hub-questions-and-roles`, on top of [`NEW-PRD-NOTES.md`](NEW-PRD-NOTES.md).

## Ten questions a day
- (Since then, five questions for PRDs always wait: [`PRD-QUESTIONS-NOTES.md`](PRD-QUESTIONS-NOTES.md).)
- Whoever decides opportunities is asked at most `questionsPerDay` questions a day (Settings › Agent, 10 by
  default), from every agent and colleague together. `ally-be/src/product-hub/question-budget/` is the only
  place it is applied: whatever keeps questions registers a source, whatever shows them asks `only(…)`.
- Counted: agents' cards, questions passed on, "outside the strategy bets", questions on the agent's drafts,
  and what the agent learned. Not counted: PRDs to decide, picking who leads one, and the person's own work.
- Best first: an agent that is stopped, then a colleague who waits, then the rest, then tuning; oldest first
  inside each. A day is India time. A place used is used, so answering one doesn't bring an eleventh.
- What doesn't fit stays open and competes again the next day. The page says how many wait. A card taken back
  shows again whatever the count. If the limit can't be read, everything shows.
- People who don't decide opportunities have no limit. They keep the older cap of ten cards per agent; for
  whoever decides, the day's limit replaces it, or the count of what waits would be short.

## Who may do what
Every Hub, Strategy and Roadmap write was read. Reading, notes, comments and an idea of one's own are open to
everyone who has the Hub. The rest:

| Action | Who | Where it is checked |
|---|---|---|
| Accept, reject, send back, put off a PRD; edit a shelf PRD; react to the agent's cards | `decide_opportunity` | `OwnerDecisionsService`, `HubShelfService`, `HubGeneratorService.react`, `HubAgentLearningService.decide` |
| Choose who leads | `pick_leader` | `OpportunitiesService.chooseLeader` |
| Stage, details, archive, not pursuing, reopen, send to Builder, edit its PRD | **new:** `update_roadmap`, its leader, and `decide_opportunity` | `mayUpdateRoadmap` |
| Mark released | its leader | `OpportunityLifecycleService.markReleased` |
| Order of the Roadmap | product owners and Settings editors | `RoadmapOrderService` |
| Settings, metrics, lessons, runs, the old Roadmap import | `look_after_settings` / Settings editors | `ProductHubAccessService` |
| Strategy: answer, edit, remove, put back, comment, settings | the platform-only `strategy_agent` toggle | the controller |
| Post an agent's card | the platform key | `ApiAuthGuard` |

The gap closed: an idea's owner could move their own opportunity to "To Build" or send it to Builder. They
still can until someone sets the job **Updates the Roadmap** in Settings › People, so nothing changes for
anyone on release.

## Removing a strategy statement
- `POST /v1/strategy-agent/elements/:id/remove` and `/restore`, and `GET /v1/strategy-agent/removed`.
- It publishes a new version at once. The statement is kept (`retiredAt`) and listed under "Removed
  statements" with Put back. The agent is told not to write it again.

## Left out
- A changed goal or size does not yet send a PRD back to the shelf.
- "Strategy owner" is still whoever holds the toggle, and Strategy's questions go to whoever opened it last.

## How to test
`npx jest src/product-hub/test/question-budget.spec.ts`; with `PRODUCT_HUB_TEST_DB`,
`question-budget.pg.spec.ts` and `strategy-removals.pg.spec.ts`; ally-web `RoadmapStrategyPage.test.tsx`.

Tried in the app with made-up data (12-30): 13 cards showed 10 and said 3 wait; deciding one left 9; a
statement was removed and put back. The Strategy page's two columns now wrap by the room they have.

## Order of release
ally-be, then the admin dashboard. The migration only adds.
