import type {
  ChartPoint,
  ChartSeriesMeta,
  DonutDatum,
  ChartThreshold,
  ChartTone,
} from "@ally-ui-mono/design-system/charts";

import { CONTEXT, PALETTE, STAT } from "./chartScales";

import type { ColorScale } from "./chartScales";

/**
 * Props for the design-system charts, built the way the analytics screens want them. A card calls
 * one builder for its kind of chart, then draws the library chart:
 *
 *     <ColumnChart title="New users" hideTitle data={pointsFromRows(series)} {...timeBarProps({...})} />
 *
 * The colour scale stays the screens' own: each named analytics colour keeps its meaning on the
 * chart (green good, red bad, gold pending, grey context), mapped here to the library's colours,
 * which follow light and dark on their own.
 */

/** What each analytics colour is on a chart. A colour nobody named takes the chart colours in order. */
const TONE_BY_COLOUR: Record<string, ChartTone> = {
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
};

export const toneOf = (colour: string | undefined): ChartTone | undefined =>
  colour ? (TONE_BY_COLOUR[colour] ?? TONE_BY_COLOUR[colour.toLowerCase()]) : undefined;

/** Series meta from a colour scale: each named series in its analytics colour. */
export const seriesOf = (
  scale: ColorScale,
  extra: (name: string) => ChartSeriesMeta = () => ({}),
): Record<string, ChartSeriesMeta> =>
  Object.fromEntries(
    Object.entries(scale).map(([name, colour]) => {
      const tone = toneOf(colour);
      return [name, { ...(tone !== undefined ? { tone } : {}), ...extra(name) }];
    }),
  );

/** The one series of a chart whose categories are on the axis: its colour and what it measures. */
const lone = (scale: ColorScale, label: string): Record<string, ChartSeriesMeta> => {
  const tone = toneOf(Object.values(scale)[0]);
  return { "": { label, ...(tone !== undefined ? { tone } : {}) } };
};

/** `"300px"` or `300` to pixels; anything else is left to the library's own height. */
export const px = (height: string | number | undefined): number | undefined => {
  if (typeof height === "number") return height;
  const m = /^(\d+(?:\.\d+)?)px$/.exec(height ?? "");
  return m ? Number(m[1]) : undefined;
};

export const CHART_PX = 300;

interface Base {
  /** Names the chart for screen readers; the card above it carries the visible title. */
  title?: string;
  leftTitle?: string;
  bottomTitle?: string;
  /** Each series' name and its analytics colour. Required: colour must mean something. */
  colorScale: ColorScale;
  legend?: boolean;
  height?: string;
  /** Fix the value axis, for bounded scales (a 1–5 rating, a 0–100 score). */
  domain?: [number, number];
  /** Value-axis tick positions; use `integerTickValues` for counts of people or events. */
  valueTicks?: number[];
  /** Value-axis tick and tooltip text. */
  formatY?: (y: number) => string;
  thresholds?: ChartThreshold[];
}

const common = (o: Base, defaults: { title: string; legend?: boolean }) => ({
  title: o.title ?? defaults.title,
  hideTitle: true as const,
  height: px(o.height) ?? CHART_PX,
  legend: o.legend ?? defaults.legend,
  yDomain: o.domain,
  yTicks: o.valueTicks,
  formatY: o.formatY,
  thresholds: o.thresholds,
});

/** Line chart over time or order (x = `key`). Straight segments: a gap is a real gap. */
export const lineProps = (
  o: Base & {
    dots?: boolean;
    pointLabel?: (p: ChartPoint) => { text: string; below?: boolean } | null;
  },
) => ({
  ...common(o, { title: o.leftTitle ?? "Chart", legend: true }),
  series: seriesOf(o.colorScale),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
  straight: true as const,
  dots: o.dots,
  pointLabel: o.pointLabel,
});

/** One bar per period (x = `key`), for any series whose x-axis is time. */
export const timeBarProps = (o: Base) => ({
  ...common(o, { title: o.leftTitle ?? "Chart", legend: false }),
  series: seriesOf(o.colorScale),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
});

/** One bar per category (x = `group`), for comparisons with no order in time. */
export const barProps = (o: Base) => ({
  ...common(o, { title: o.leftTitle ?? "Chart", legend: false }),
  series: lone(o.colorScale, o.leftTitle || "Value"),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
});

/** Horizontal bars, labels down the side: long or free-text category names. */
export const hBarProps = (o: Base) => ({
  ...common(o, { title: o.bottomTitle ?? "Chart", legend: false }),
  series: lone(o.colorScale, o.bottomTitle || "Value"),
  xTitle: o.leftTitle || undefined,
  yTitle: o.bottomTitle,
  horizontal: true as const,
});

/** Stacked bars over time (x = `key`). */
export const stackedBarProps = (o: Base) => ({
  ...common(o, { title: o.leftTitle ?? "Chart", legend: true }),
  series: seriesOf(o.colorScale),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
  mode: "stacked" as const,
});

/**
 * Bars on the left axis, a line on the right (x = `key`). Only for a line that is the running
 * total of the bars: the same quantity at two aggregations. Both axis titles are required.
 */
export const comboProps = (
  o: Omit<Base, "domain"> & {
    barGroup: string;
    lineGroup: string;
    leftTitle: string;
    rightTitle: string;
    rightTicks?: number[];
  },
) => ({
  ...common(o, { title: o.leftTitle, legend: true }),
  series: seriesOf(o.colorScale, name =>
    name === o.lineGroup
      ? { kind: "line" as const, axis: "right" as const }
      : { kind: "bar" as const },
  ),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
  yRightTitle: o.rightTitle,
  yRightTicks: o.rightTicks,
});

/** Two measured axes (x = `x`, y = `y`): "is there a relationship?". Colour is never per point. */
export const scatterProps = (o: Base & { xDomain?: [number, number] }) => ({
  title: o.title ?? o.leftTitle ?? "Chart",
  hideTitle: true as const,
  height: px(o.height) ?? CHART_PX,
  legend: o.legend,
  series: seriesOf(o.colorScale),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
  yDomain: o.domain,
  xDomain: o.xDomain,
});

/** Donut slices from `{group, value}` rows, each in its analytics colour. */
export const donutData = (
  rows: ReadonlyArray<{ group?: string; value?: number | null }>,
  colorScale: ColorScale,
): DonutDatum[] =>
  rows.flatMap(r => {
    if (typeof r.value !== "number") return [];
    const tone = toneOf(colorScale[r.group ?? ""]);
    return [{ label: r.group ?? "", value: r.value, ...(tone !== undefined ? { tone } : {}) }];
  });

/** Scatter points from `{group, x, y}` rows; the group is the series. */
export const scatterPoints = (
  rows: ReadonlyArray<{ group?: string; x?: number; y?: number | null }>,
): Array<{ x: number; y: number; series?: string }> =>
  rows.flatMap(r =>
    typeof r.x === "number" && typeof r.y === "number"
      ? [{ x: r.x, y: r.y, series: r.group ?? "" }]
      : [],
  );

/** Donut: keep to about four slices; group the tail into "Other". */
export const donutProps = (o: { title?: string; centerLabel?: string; height?: string }) => ({
  title: o.title ?? o.centerLabel ?? "Chart",
  hideTitle: true as const,
  height: px(o.height) ?? CHART_PX,
  centerLabel: o.centerLabel || undefined,
});

/**
 * A stacked area (the contributions) with a line (their sum) over it, on ONE value axis: the
 * line is the sum of the layers at the same aggregation, so it gets no scale of its own.
 */
export const stackedAreaLineProps = (o: Base & { areaGroups: string[]; lineGroup: string }) => ({
  ...common(o, { title: o.leftTitle ?? "Chart", legend: true }),
  series: seriesOf(o.colorScale, name =>
    name === o.lineGroup ? { kind: "line" as const } : { kind: "area" as const },
  ),
  xTitle: o.bottomTitle || undefined,
  yTitle: o.leftTitle,
});
