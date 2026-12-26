import {
  AreaChart as LibAreaChart,
  ColumnChart,
  ComboChart as LibComboChart,
  DonutChart as LibDonutChart,
  LineChart as LibLineChart,
  ScatterChart as LibScatterChart,
} from "@ally-ui-mono/design-system/charts";

import {
  type CarbonOptions,
  type CarbonRow,
  translateCartesian,
  translateCombo,
  translateDonut,
  translateLine,
  translateScatter,
} from "./translate";

/**
 * The Carbon chart names, drawing design-system charts. A screen keeps passing Carbon-shaped
 * `data` and `options`; see {@link ./translate} for what carries over. Delete this layer when
 * every call site passes library props. The chart's title is kept for screen readers only: the
 * screens put each chart under their own card heading.
 */
export interface CarbonChartProps {
  data: ReadonlyArray<object>;
  options?: object;
}

const rowsOf = (p: CarbonChartProps) => p.data as CarbonRow[];
const optsOf = (p: CarbonChartProps) => (p.options ?? {}) as CarbonOptions;

export function LineChart(p: CarbonChartProps) {
  return <LibLineChart {...translateLine(rowsOf(p), optsOf(p))} hideTitle />;
}

export function AreaChart(p: CarbonChartProps) {
  const t = translateCartesian(rowsOf(p), optsOf(p));
  const stacked = Boolean((optsOf(p).axes?.left as { stacked?: boolean } | undefined)?.stacked);
  return <LibAreaChart {...t} hideTitle stacked={stacked} />;
}

const bar = (mode: "simple" | "grouped" | "stacked") =>
  function BarChart(p: CarbonChartProps) {
    // Category labels down the left, values along the bottom: a horizontal bar chart.
    const left = optsOf(p).axes?.left;
    const horizontal = left?.mapsTo === "group" || left?.scaleType === "labels";
    const t = translateCartesian(rowsOf(p), optsOf(p), horizontal);
    return <ColumnChart {...t} hideTitle mode={mode} horizontal={horizontal} />;
  };

export const SimpleBarChart = bar("simple");
export const GroupedBarChart = bar("grouped");
export const StackedBarChart = bar("stacked");

export function ComboChart(p: CarbonChartProps) {
  const t = translateCombo(rowsOf(p), optsOf(p));
  return <LibComboChart {...t} hideTitle />;
}

export function ScatterChart(p: CarbonChartProps) {
  return <LibScatterChart {...translateScatter(rowsOf(p), optsOf(p))} hideTitle />;
}

export function DonutChart(p: CarbonChartProps) {
  return <LibDonutChart {...translateDonut(rowsOf(p), optsOf(p))} hideTitle />;
}
