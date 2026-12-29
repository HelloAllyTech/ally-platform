# Metrics Ally reads by itself (12-30)

Branch `feat/product-hub-metric-readings`, on top of [`WATCH-LIST-NOTES.md`](WATCH-LIST-NOTES.md). Metrics used to change
only when someone typed a number in, yet every "did this PRD pay off?" rests on them.

## What people see
Settings › Metrics, when adding or editing one: **Who adds its values?** People, by hand, or Ally, every week. For Ally,
pick one of five numbers. The metric then says how it is counted (its own "How it's measured" box is for the ones kept by hand), "Ally" stands in the history as who added a value, and a
read that gave nothing says why.

| Number | From |
|---|---|
| Active organisations | `metric-readings.store.ts`; the rule (how many learners, what share, how many weeks) is set on the metric |
| Learners who clearly improve | the Effectiveness funnel |
| Average practice rating | the Customer page's ratings, each organisation once |
| AI cost of a practice session | the Session cost chart, last 30 days |
| AI cost of a bot chat | Billing › Costs, last 30 days |

## How it works
`HubMetricReadingsService.advance` runs on the 15-minute tick before anything else, also while the agent is off: it only
counts, so there is no model and no cost. Each metric is read weekly; one that broke is tried the next day. Setting a
reading reads it at once.

## Decisions
- **Counted the same way every time**, so a result compares with its start [FP-2268], and the page always says how
  [FP-2274]. Changing the way of counting warns that older values can't be compared.
- **The same code as the charts**, so the Hub never disagrees with Analytics.
- **Too few is not a value.** Under 20 sessions or chats, or 10 ratings, it says so instead of saving a shaky number.
- **The rule for an active organisation lives in the database**, not here: it is strategy.
- People can still add a value by hand to a metric Ally reads; the newest for a day wins.

## Linked to the strategy (branch `feat/product-hub-metrics-follow-strategy`)
A metric can name the strategy statement it measures. We keep what the statement said then; when it is reworded or
leaves the strategy, the metric says so in its closed row, shows was and now, and offers **Still right**. Only that
button, or picking a statement, counts as having looked. Statements go only to the people who may change metrics.
A metric kept by hand with no value for 45 days says it needs one: results are checked by measuring repeatedly
[FP-2276].

## Not done
- Failed releases, known weaknesses in packages, bot repeat use, new bots that reach a real user, and spending on
  organisations' own keys have no reading yet.
- Nothing outside Settings › Metrics says that a metric needs a look.

## Test
`metric-readings.spec.ts`, `metric-readings.pg.spec.ts` (`PRODUCT_HUB_TEST_DB`), `metrics.test.tsx`.
