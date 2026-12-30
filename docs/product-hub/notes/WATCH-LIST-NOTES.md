# The watch list: the world outside Ally (12-30)

Branch `feat/product-hub-watch-list`, on top of [`PM-JOBS-NOTES.md`](PM-JOBS-NOTES.md). The outside-world stage: the agent
keeps a list of organisations and places, checks each weekly, and looks closer when asked or when something big happens.

## What people see
Settings › Watch list. What changed lately comes first, each change with its date and page; then the list. Whoever looks
after Settings adds, takes off and asks for a closer look; once the shelf is on, everyone in the Hub reads it.

## How it works
`ally-be/src/product-hub/watch-list/`, moved on by the Hub agent's 15-minute tick (`HubWatchListService.advance`).

| Work | When | Calls |
|---|---|---|
| Check one | weekly, two a tick; a failed one the next day | search (Flash) + read (Flash) |
| Look closer | when someone asks, or once a week for a big change | search (Pro) |
| Add to the list | monthly, three at most, until the list holds 25 | search (Pro) + read (Flash) |

It starts with Y Combinator and Product Hunt. One taken off keeps its row, so it is never added again.

## Decisions
- **Context, never evidence.** Its source is in `CONTEXT_SOURCES` (ally-be and ally-ai) beside the code lookups: a PRD can
  cite it, but it counts for nothing toward the bar, and the critic refuses "others built it" as the reason [FP-1966].
- **Two calls, not one.** Asked straight for a dated list, Flash answered "nothing new" without searching in 9 of 12
  tries. Asked a plain question it searched for named organisations every time; a second call makes the list.
- **No search, no answer.** An answer without a search is asked again of Pro, then fails. "Nothing changed" is only saved
  after a real search.
- **A date must be in the passage it came from.** One trial gave a real launch another launch's date. `saysDay` drops those.
- **Each check looks two weeks behind the last one**, and known changes are left out, because two searches a minute apart
  found different things.
- **Only public words leave.** Questions hold the organisation's name and website, one public line on what Ally does, and
  what someone typed for a closer look (the dialog says so). Never Hub or strategy text.
- **Links.** Google's redirects stop working after some weeks, so the page's own address is saved.

## Money
About $0.04 a check: 25 on the list is about $4 a month. Checks stop at 80% of the month's budget. With one budget for all
agents set, the search fees are in it (`agents-budget.service.ts`); with only the Hub's own limit they are not.

## Off
Settings › Agent › What it reads › Watch list, or the agent itself. A person can still ask for a closer look.

## Not done
- Target organisations imported in the Strategy Agent are not copied to this list.
- An entry can't be edited, only taken off and added again.

## Test
`watch-list.spec.ts`, `watch-list.pg.spec.ts` (`PRODUCT_HUB_TEST_DB`), `watchList.test.tsx`.
