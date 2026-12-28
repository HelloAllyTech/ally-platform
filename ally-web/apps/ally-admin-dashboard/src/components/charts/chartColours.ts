import { registerChartColours } from "@ally-ui-mono/ui-shared/lib/carbon-chart-adapter/translate";

import { CONTEXT, PALETTE, STAT } from "../../pages/Analytics/chartScales";

/**
 * The analytics palette in design-system colours: what each named colour means on a chart keeps
 * its meaning (green good, red bad, gold pending, grey context), and the rest take the chart
 * colours in order.
 */
registerChartColours({
  [PALETTE.blue]: "accent",
  [PALETTE.lightBlue]: 1,
  [PALETTE.cyan]: 5,
  [PALETTE.teal]: 5,
  [PALETTE.darkTeal]: 5,
  [PALETTE.green]: "success",
  [PALETTE.purple]: 4,
  [PALETTE.indigo]: 4,
  [PALETTE.magenta]: 7,
  [PALETTE.red]: "danger",
  [PALETTE.darkRed]: "danger",
  [PALETTE.orange]: 2,
  [PALETTE.gold]: "warning",
  [PALETTE.gray]: "muted",
  [CONTEXT.faint]: "muted",
  [CONTEXT.line]: "muted",
  [CONTEXT.strong]: "muted",
  [STAT.p50]: 1,
  [STAT.avg]: 1,
  [STAT.p95]: 1,
});
