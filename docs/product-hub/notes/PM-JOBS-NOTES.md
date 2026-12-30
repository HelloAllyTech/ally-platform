# The Hub agent does the PM Agent's work (12-30)

Branch `feat/product-hub-pm-jobs`, on top of [`ONE-BUDGET-NOTES.md`](ONE-BUDGET-NOTES.md). The second piece of making
the agents one. No migration and no new model call.

## Why the PM Agent's pipeline was not ported
[`G6-RETIRE-TS-PM-AGENT-NOTES.md`](G6-RETIRE-TS-PM-AGENT-NOTES.md) measured it: 48 runs in 60 days made 12 cards, and
its LangGraph port was never shown to be better. The Hub agent already has the harder checks, the shelf and most of
the same evidence. So it gets the evidence it lacked, and the PM Agent's own lanes, critic and cards are not carried over.

| PM Agent lane | Where the Hub agent gets it |
|---|---|
| Analytics | `analytics`, `org_usage`, `quality_judges` (already there) |
| UX signals | `ux_signals` (already there) |
| Strategy and content | the strategy, `strategy_questions`, notes (already there) |
| Infra cost | **new** `ai_costs`: each AI job's cost, this week against last; the three biggest, and others that moved by 30% |
| Code health | **new** `unused_code`: parts with 10 or more unused items in the weekly report, not yet decided; plus `codebase` lookups |
| Revisions | the Hub's own send back and edit |

Both new sources are totals only, and on by default like the others.

## The switch
Settings › Agent › What it reads: "Do the PM Agent's work too" (`hubAgent.runsPmJobs`, **off** by default).

`pm-agent/service/pm-agent-takeover.service.ts` is true only while the switch **and** the Hub agent are on, so switching
the Hub agent off never leaves nobody looking. While true:
- the PM Agent starts no daily run, Run now, Revise now or lessons, and its page says why
- a run already going finishes
- its cards can still be decided; accepted ones are filed and followed; its past findings stay a source for the Hub
- its own settings are untouched, so switching back brings it back as it was

## Lost while it is on
- The code health lane read code freely, looking for problems. The Hub agent looks code up only for a theme it has.
- The PM Agent asked its own questions. The Hub agent asks its own, under the daily limit.

## Next
One memory: what the PM Agent learned (`pm_agent_memory`) is not read by the Hub agent yet. Deleting the PM Agent's code
comes after the switch has been on for a while.

## Test
`pm-jobs.spec.ts`; the new connectors' SQL and the switch in `signal-connectors.pg.spec.ts` (`PRODUCT_HUB_TEST_DB`).
