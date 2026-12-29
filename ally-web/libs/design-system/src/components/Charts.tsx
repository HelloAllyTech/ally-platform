import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  cloneElement,
  useMemo,
} from "react";

import {
  Area,
  AreaChart as RAreaChart,
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart as RLineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart as RScatterChart,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useReducedMotion } from "../motion/useReducedMotion";

/**
 * Charts for every screen, one look: slim marks, a quiet grid, series colours from the
 * `--ds-chart-1..8` tokens (light and dark), the library's own type. Every chart takes the same
 * long-form data (one row per point: `x`, `y` and an optional `series`), names itself with a
 * `title`, and renders an accessible table of its numbers beside the picture, so the data is never
 * only in the drawing.
 */

/** One point. Points that share a `series` are drawn as one line, one set of bars, one area. */
export interface ChartPoint {
  x: string | number;
  /** `null` is a period that was not measured: a line breaks there and a bar is left out, never a zero. */
  y: number | null;
  series?: string;
}

/** A row as a screen's data builder produces it: a category (`key`), a series (`group`) and a value. */
export interface ChartRow {
  group?: string;
  key?: string | number;
  value?: number | null;
}

/**
 * Rows to chart points. A row with a `key` is a point of the series named by its `group`
 * (x = key); a row with only a `group` is a category on its own (x = group). A keyed row whose
 * value is `null` stays as a gap in its series; a category without a number is left out.
 */
export const pointsFromRows = (rows: ReadonlyArray<ChartRow>): ChartPoint[] =>
  rows.flatMap<ChartPoint>(r => {
    if (r.key !== undefined) {
      // A keyed row with no number is a gap in its series; the x stays on the axis.
      return r.value === undefined ? [] : [{ x: r.key, y: r.value, series: r.group ?? "" }];
    }
    return typeof r.value === "number" ? [{ x: r.group ?? "", y: r.value }] : [];
  });

/** A series colour: one of the eight chart colours, or one of the meaning colours. */
export type ChartTone =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "muted";

export interface ChartSeriesMeta {
  /** Shown in the legend, tooltip and table instead of the series name. */
  label?: string;
  tone?: ChartTone;
  /** Combo charts only: draw this series as bars, a line or a stacked area (default bars). */
  kind?: "bar" | "line" | "area";
  /** Combo charts only: read this series against the right-hand value axis (default left). */
  axis?: "left" | "right";
}

export interface ChartThreshold {
  value: number;
  label?: string;
  tone?: ChartTone;
}

interface ChartBaseProps {
  /** Names the chart on screen and for screen readers. */
  title: string;
  /** Keep the title for screen readers only, when the chart already sits under a visible heading. */
  hideTitle?: boolean;
  data: ChartPoint[];
  /** Per-series look, keyed by the series name used in `data`. */
  series?: Record<string, ChartSeriesMeta>;
  /** Drawn on the value axis, e.g. "%" or " min". */
  unit?: string;
  xTitle?: string;
  yTitle?: string;
  /** Fix the value axis range instead of fitting it to the data (zero is always included otherwise). */
  yDomain?: [number, number];
  /** Value-axis tick positions, instead of the automatic ones. */
  yTicks?: number[];
  formatX?: (x: string | number) => string;
  formatY?: (y: number) => string;
  thresholds?: ChartThreshold[];
  /** Pixels. Default 300. */
  height?: number;
  /** Pixels. Leave out to fill the available width. */
  width?: number;
  /** Show the legend. Default: when there is more than one series. */
  legend?: boolean;
  /** Said when `data` is empty. */
  emptyMessage?: string;
}

const toneColour = (tone: ChartTone): string =>
  typeof tone === "number" ? `var(--ds-chart-${tone})` : `var(--ds-${tone})`;

interface ResolvedSeries {
  id: string;
  name: string;
  label: string;
  colour: string;
  kind: "bar" | "line" | "area";
  axis: "left" | "right";
}

const resolveSeries = (
  data: ChartPoint[],
  meta: Record<string, ChartSeriesMeta> | undefined,
): ResolvedSeries[] => {
  const names: string[] = [];
  data.forEach(p => {
    const n = p.series ?? "";
    if (!names.includes(n)) names.push(n);
  });
  if (names.length === 0) names.push("");
  return names.map((name, i) => {
    const m = meta?.[name] ?? {};
    return {
      id: `s${i}`,
      name,
      label: m.label ?? (name || "Value"),
      colour: toneColour(m.tone ?? (((i % 8) + 1) as ChartTone)),
      kind: m.kind ?? "bar",
      axis: m.axis ?? "left",
    };
  });
};

/** Long data to one row per x with a column per series, in first-seen order. */
const pivot = (data: ChartPoint[], series: ResolvedSeries[]) => {
  const xs: Array<string | number> = [];
  data.forEach(p => {
    if (!xs.includes(p.x)) xs.push(p.x);
  });
  const byName = new Map(series.map(s => [s.name, s.id]));
  return xs.map(x => {
    const row: Record<string, string | number | null | undefined> = { x };
    data.forEach(p => {
      if (p.x === x) row[byName.get(p.series ?? "") ?? "s0"] = p.y;
    });
    return row;
  });
};

const AXIS_TEXT = { fill: "var(--ds-muted)", fontSize: 12, fontFamily: "var(--ds-font-sans)" };
const AXIS_LINE = { stroke: "var(--ds-line-strong)" };
const GRID = { stroke: "var(--ds-line)", strokeDasharray: "2 4", vertical: false } as const;

const fmtDefault = (unit: string) => (v: number) => `${Number(v).toLocaleString()}${unit}`;

function TooltipBox({
  active,
  payload,
  label,
  series,
  formatX,
  formatY,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; value?: number | string; name?: string }>;
  label?: string | number;
  series: ResolvedSeries[];
  formatX: (x: string | number) => string;
  formatY: (y: number) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="ds-type-caption rounded-ds-sm border border-ds-line bg-ds-surface p-ds-2 text-ds-ink shadow-ds-float">
      {label !== undefined && label !== "" && (
        <div className="mb-ds-1 font-medium">{formatX(label)}</div>
      )}
      {payload.map(item => {
        const s = series.find(r => r.id === item.dataKey);
        return (
          <div key={String(item.dataKey ?? item.name)} className="flex items-center gap-ds-2">
            <span
              aria-hidden
              className="inline-block h-2 w-2"
              style={{ backgroundColor: s?.colour ?? "var(--ds-chart-1)" }}
            />
            <span className="text-ds-muted">{s?.label ?? item.name}</span>
            <span className="ml-auto pl-ds-3 tabular-nums">
              {typeof item.value === "number" ? formatY(item.value) : item.value}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Legend({ series }: { series: ResolvedSeries[] }) {
  return (
    <ul className="ds-type-caption m-0 mt-ds-2 flex list-none flex-wrap gap-x-ds-4 gap-y-ds-1 p-0 text-ds-ink-2">
      {series.map(s => (
        <li key={s.id} className="flex items-center gap-ds-1">
          <span
            aria-hidden
            className="inline-block h-2 w-2"
            style={{ backgroundColor: s.colour }}
          />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

interface FrameProps {
  title: string;
  hideTitle?: boolean;
  height: number;
  width?: number;
  empty?: boolean;
  emptyMessage?: string;
  xTitle?: string;
  yTitle?: string;
  legendSeries?: ResolvedSeries[];
  table: { head: string[]; rows: Array<Array<string | number>> };
  chart: ReactElement<{ width?: number; height?: number }>;
  overlay?: ReactNode;
}

function Frame({
  title,
  hideTitle,
  height,
  width,
  empty,
  emptyMessage = "No data to show yet.",
  xTitle,
  yTitle,
  legendSeries,
  table,
  chart,
  overlay,
}: FrameProps) {
  return (
    <figure className="m-0">
      {!hideTitle && <figcaption className="ds-type-label mb-ds-2 text-ds-ink">{title}</figcaption>}
      {empty ? (
        <p
          role="status"
          className="ds-type-body-compact m-0 flex items-center justify-center rounded-ds-card border border-dashed border-ds-line text-ds-muted"
          style={{ height }}
        >
          {emptyMessage}
        </p>
      ) : (
        <>
          {yTitle && <div className="ds-type-caption mb-ds-1 text-ds-muted">{yTitle}</div>}
          <div role="img" aria-label={title} className="relative" style={{ height }}>
            {width ? (
              cloneElement(chart, { width, height })
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {chart}
              </ResponsiveContainer>
            )}
            {overlay}
          </div>
          {xTitle && (
            <div className="ds-type-caption mt-ds-1 text-center text-ds-muted">{xTitle}</div>
          )}
          {legendSeries && <Legend series={legendSeries} />}
          <table className="sr-only" aria-label={hideTitle ? title : undefined}>
            {!hideTitle && <caption>{title}</caption>}
            <thead>
              <tr>
                {table.head.map(h => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) =>
                    j === 0 ? (
                      <th key={j} scope="row">
                        {c}
                      </th>
                    ) : (
                      <td key={j}>{c}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}

/** Zero stays on the axis (counts, rates and durations have a meaningful zero) unless a range is given. */
type AxisDomain = ComponentProps<typeof YAxis>["domain"];

const yDomainOf = (given?: [number, number]): AxisDomain =>
  given ?? [(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)];

/** What every cartesian chart needs, worked out once from the props. */
function useCartesian(p: ChartBaseProps) {
  const reduced = useReducedMotion();
  const series = useMemo(() => resolveSeries(p.data, p.series), [p.data, p.series]);
  const rows = useMemo(() => pivot(p.data, series), [p.data, series]);
  const formatX = p.formatX ?? String;
  const formatY = p.formatY ?? fmtDefault(p.unit ?? "");
  const showLegend = p.legend ?? series.length > 1;
  return {
    reduced,
    series,
    rows,
    formatX,
    formatY,
    yDomain: yDomainOf(p.yDomain),
    yTicks: p.yTicks,
    legendSeries: showLegend ? series : undefined,
    table: {
      head: [p.xTitle ?? "Label", ...series.map(s => s.label)],
      rows: rows.map(r => [
        formatX(r.x as string | number),
        ...series.map(s => (typeof r[s.id] === "number" ? formatY(r[s.id] as number) : "")),
      ]),
    },
  };
}

const axes = (c: ReturnType<typeof useCartesian>, horizontal = false) => (
  <>
    <CartesianGrid {...GRID} vertical={horizontal} horizontal={!horizontal} />
    {horizontal ? (
      <>
        <XAxis
          type="number"
          tick={AXIS_TEXT}
          axisLine={false}
          tickLine={false}
          tickFormatter={c.formatY}
          domain={c.yDomain}
          ticks={c.yTicks}
        />
        <YAxis
          type="category"
          dataKey="x"
          width={96}
          tick={AXIS_TEXT}
          axisLine={AXIS_LINE}
          tickLine={false}
          tickFormatter={c.formatX}
        />
      </>
    ) : (
      <>
        <XAxis
          dataKey="x"
          tick={AXIS_TEXT}
          axisLine={AXIS_LINE}
          tickLine={false}
          tickFormatter={c.formatX}
          minTickGap={12}
        />
        <YAxis
          tick={AXIS_TEXT}
          axisLine={false}
          tickLine={false}
          width={48}
          tickFormatter={c.formatY}
          domain={c.yDomain}
          ticks={c.yTicks}
        />
      </>
    )}
    <RTooltip
      cursor={{ stroke: "var(--ds-line-strong)", fill: "var(--ds-sunken)", fillOpacity: 0.6 }}
      content={<TooltipBox series={c.series} formatX={c.formatX} formatY={c.formatY} />}
    />
  </>
);

const thresholdLines = (
  list: ChartThreshold[] | undefined,
  formatY: (y: number) => string,
  /** Bars run sideways, so the value axis is the horizontal one and a threshold is a vertical line. */
  horizontal = false,
) =>
  (list ?? []).map(t => (
    <ReferenceLine
      key={`${t.value}-${t.label ?? ""}`}
      {...(horizontal ? { x: t.value } : { y: t.value })}
      stroke={toneColour(t.tone ?? "danger")}
      strokeDasharray="4 4"
      label={{
        value: t.label ?? formatY(t.value),
        position: horizontal ? "insideTopLeft" : "insideTopRight",
        fill: "var(--ds-muted)",
        fontSize: 12,
      }}
    />
  ));

export interface LineChartProps extends ChartBaseProps {
  /** Straight segments instead of a smoothed curve. */
  straight?: boolean;
  /** Dots on every point. Default: only when there are 40 points or fewer. */
  dots?: boolean;
  /**
   * A small text beside a point, such as the sample size behind it: return `null` for none, and
   * `below` to put it under the point rather than over. It is for sighted readers only; the same
   * numbers belong in the chart's table or a detail view.
   */
  pointLabel?: (point: ChartPoint) => { text: string; below?: boolean } | null;
}

/** Trend over time or order: one line per series. */
export function LineChart(props: LineChartProps) {
  const c = useCartesian(props);
  const dots = props.dots ?? c.rows.length <= 40;
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 300}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      xTitle={props.xTitle}
      yTitle={props.yTitle}
      legendSeries={c.legendSeries}
      table={c.table}
      chart={
        <RLineChart data={c.rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          {axes(c)}
          {thresholdLines(props.thresholds, c.formatY)}
          {c.series.map(s => (
            <Line
              key={s.id}
              dataKey={s.id}
              name={s.label}
              type={props.straight ? "linear" : "monotone"}
              stroke={s.colour}
              strokeWidth={2}
              dot={dots ? { r: 3, fill: s.colour, strokeWidth: 0 } : false}
              activeDot={{ r: 4 }}
              isAnimationActive={!c.reduced}
              label={
                props.pointLabel
                  ? (l: {
                      x?: string | number;
                      y?: string | number;
                      index?: number;
                      value?: unknown;
                    }) => {
                      const row = c.rows[l.index ?? -1];
                      const found =
                        row && typeof l.value === "number"
                          ? props.pointLabel?.({
                              x: row.x as string | number,
                              y: l.value,
                              series: s.name,
                            })
                          : null;
                      return found && typeof l.x === "number" && typeof l.y === "number" ? (
                        <text
                          key={`${s.id}-${l.index}`}
                          x={l.x}
                          y={found.below ? l.y + 16 : l.y - 8}
                          textAnchor="middle"
                          aria-hidden
                          fontSize={11}
                          fill="var(--ds-muted)"
                        >
                          {found.text}
                        </text>
                      ) : (
                        <g key={`${s.id}-${l.index}`} />
                      );
                    }
                  : false
              }
            />
          ))}
        </RLineChart>
      }
    />
  );
}

export interface AreaChartProps extends ChartBaseProps {
  /** Stack the series on top of each other. */
  stacked?: boolean;
}

/** Volume over time or order: the area under each line is filled lightly. */
export function AreaChart(props: AreaChartProps) {
  const c = useCartesian(props);
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 300}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      xTitle={props.xTitle}
      yTitle={props.yTitle}
      legendSeries={c.legendSeries}
      table={c.table}
      chart={
        <RAreaChart data={c.rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          {axes(c)}
          {thresholdLines(props.thresholds, c.formatY)}
          {c.series.map(s => (
            <Area
              key={s.id}
              dataKey={s.id}
              name={s.label}
              type="monotone"
              stackId={props.stacked ? "stack" : undefined}
              stroke={s.colour}
              strokeWidth={2}
              fill={s.colour}
              fillOpacity={0.18}
              isAnimationActive={!c.reduced}
            />
          ))}
        </RAreaChart>
      }
    />
  );
}

export interface ColumnChartProps extends ChartBaseProps {
  /** One bar per x (simple), bars side by side per x (grouped) or stacked. Default: simple for one series, grouped for several. */
  mode?: "simple" | "grouped" | "stacked";
  /** Bars run left to right, with the labels down the side. */
  horizontal?: boolean;
}

/** Compare categories: simple, grouped or stacked bars. */
export function ColumnChart(props: ColumnChartProps) {
  const c = useCartesian(props);
  const mode = props.mode ?? (c.series.length > 1 ? "grouped" : "simple");
  const horizontal = Boolean(props.horizontal);
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 300}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      xTitle={props.xTitle}
      yTitle={props.yTitle}
      legendSeries={c.legendSeries}
      table={c.table}
      chart={
        <RBarChart
          data={c.rows}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
          barGap={2}
          barCategoryGap="30%"
        >
          {axes(c, horizontal)}
          {thresholdLines(props.thresholds, c.formatY, horizontal)}
          {c.series.map(s => (
            <Bar
              key={s.id}
              dataKey={s.id}
              name={s.label}
              fill={s.colour}
              stackId={mode === "stacked" ? "stack" : undefined}
              radius={0}
              maxBarSize={48}
              isAnimationActive={!c.reduced}
            />
          ))}
        </RBarChart>
      }
    />
  );
}

export interface ComboChartProps extends ChartBaseProps {
  /** Stack the bar series. */
  stacked?: boolean;
  /** Title and tick positions of the right-hand value axis, drawn when a series has `axis: "right"`. */
  yRightTitle?: string;
  yRightTicks?: number[];
}

/**
 * Bars, lines and stacked areas in one chart: set `kind` in `series`. A series with `axis: "right"`
 * is read against a second value axis; use that only for the same quantity at another aggregation
 * (a running total beside its per-period bars), never for two unrelated measures.
 */
export function ComboChart(props: ComboChartProps) {
  const c = useCartesian(props);
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 300}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      xTitle={props.xTitle}
      yTitle={props.yTitle}
      legendSeries={c.legendSeries}
      table={c.table}
      chart={
        <ComposedChart
          data={c.rows}
          margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
          barCategoryGap="30%"
        >
          {axes(c)}
          {c.series.some(s => s.axis === "right") && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={AXIS_TEXT}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={c.formatY}
              domain={yDomainOf()}
              ticks={props.yRightTicks}
              label={
                props.yRightTitle
                  ? {
                      value: props.yRightTitle,
                      angle: 90,
                      position: "insideRight",
                      fill: "var(--ds-muted)",
                      fontSize: 12,
                    }
                  : undefined
              }
            />
          )}
          {thresholdLines(props.thresholds, c.formatY)}
          {c.series
            .filter(s => s.kind === "area")
            .map(s => (
              <Area
                key={s.id}
                dataKey={s.id}
                name={s.label}
                type="monotone"
                yAxisId={s.axis === "right" ? "right" : undefined}
                stackId="area"
                stroke={s.colour}
                strokeWidth={2}
                fill={s.colour}
                fillOpacity={0.18}
                isAnimationActive={!c.reduced}
              />
            ))}
          {c.series
            .filter(s => s.kind === "bar")
            .map(s => (
              <Bar
                key={s.id}
                yAxisId={s.axis === "right" ? "right" : undefined}
                dataKey={s.id}
                name={s.label}
                fill={s.colour}
                stackId={props.stacked ? "stack" : undefined}
                maxBarSize={48}
                isAnimationActive={!c.reduced}
              />
            ))}
          {c.series
            .filter(s => s.kind === "line")
            .map(s => (
              <Line
                key={s.id}
                yAxisId={s.axis === "right" ? "right" : undefined}
                dataKey={s.id}
                name={s.label}
                type="monotone"
                stroke={s.colour}
                strokeWidth={2}
                dot={{ r: 3, fill: s.colour, strokeWidth: 0 }}
                isAnimationActive={!c.reduced}
              />
            ))}
        </ComposedChart>
      }
    />
  );
}

export interface ScatterChartProps extends Omit<ChartBaseProps, "thresholds"> {
  /** Both coordinates must be numbers for a scatter chart. */
  data: Array<{ x: number; y: number; series?: string }>;
  /** Fix the horizontal axis range instead of fitting it to the data. */
  xDomain?: [number, number];
}

/** Two measures against each other, one dot per row. */
export function ScatterChart(props: ScatterChartProps) {
  const reduced = useReducedMotion();
  const series = useMemo(() => resolveSeries(props.data, props.series), [props.data, props.series]);
  const formatX = props.formatX ?? fmtDefault("");
  const formatY = props.formatY ?? fmtDefault(props.unit ?? "");
  const showLegend = props.legend ?? series.length > 1;
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 300}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      xTitle={props.xTitle}
      yTitle={props.yTitle}
      legendSeries={showLegend ? series : undefined}
      table={{
        head: ["Series", props.xTitle ?? "x", props.yTitle ?? "y"],
        rows: props.data.map(p => [
          series.find(s => s.name === (p.series ?? ""))?.label ?? "",
          formatX(p.x),
          formatY(p.y),
        ]),
      }}
      chart={
        <RScatterChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid {...GRID} vertical />
          <XAxis
            type="number"
            dataKey="x"
            domain={props.xDomain}
            tick={AXIS_TEXT}
            axisLine={AXIS_LINE}
            tickLine={false}
            tickFormatter={formatX}
          />
          <YAxis
            type="number"
            dataKey="y"
            tick={AXIS_TEXT}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={formatY}
          />
          <RTooltip
            cursor={{ strokeDasharray: "3 3", stroke: "var(--ds-line-strong)" }}
            content={({ active, payload }) =>
              active && payload && payload.length > 0 ? (
                <div className="ds-type-caption rounded-ds-sm border border-ds-line bg-ds-surface p-ds-2 text-ds-ink shadow-ds-float">
                  {formatX(Number(payload[0]?.payload?.x))},{" "}
                  {formatY(Number(payload[0]?.payload?.y))}
                </div>
              ) : null
            }
          />
          {series.map(s => (
            <Scatter
              key={s.id}
              name={s.label}
              data={props.data.filter(p => (p.series ?? "") === s.name)}
              fill={s.colour}
              isAnimationActive={!reduced}
            />
          ))}
        </RScatterChart>
      }
    />
  );
}

export interface DonutDatum {
  label: string;
  value: number;
  tone?: ChartTone;
}

export interface DonutChartProps {
  title: string;
  /** Keep the title for screen readers only, when the chart already sits under a visible heading. */
  hideTitle?: boolean;
  data: DonutDatum[];
  unit?: string;
  /** Shown in the middle under the total. */
  centerLabel?: string;
  formatValue?: (v: number) => string;
  height?: number;
  width?: number;
  emptyMessage?: string;
}

/** Parts of a whole: a ring with the total in the middle. Keep it to a handful of parts. */
export function DonutChart(props: DonutChartProps) {
  const reduced = useReducedMotion();
  const format = props.formatValue ?? fmtDefault(props.unit ?? "");
  const total = props.data.reduce((a, d) => a + d.value, 0);
  const coloured = props.data.map((d, i) => ({
    ...d,
    colour: toneColour(d.tone ?? (((i % 8) + 1) as ChartTone)),
  }));
  const asSeries: ResolvedSeries[] = coloured.map((d, i) => ({
    id: `s${i}`,
    name: d.label,
    label: `${d.label} (${format(d.value)})`,
    colour: d.colour,
    kind: "bar",
    axis: "left",
  }));
  return (
    <Frame
      title={props.title}
      hideTitle={props.hideTitle}
      height={props.height ?? 260}
      width={props.width}
      empty={props.data.length === 0}
      emptyMessage={props.emptyMessage}
      legendSeries={asSeries}
      table={{
        head: ["Part", "Value"],
        rows: props.data.map(d => [d.label, format(d.value)]),
      }}
      overlay={
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="ds-type-h3 tabular-nums text-ds-ink">{format(total)}</span>
          {props.centerLabel && (
            <span className="ds-type-caption text-ds-muted">{props.centerLabel}</span>
          )}
        </div>
      }
      chart={
        <PieChart>
          <RTooltip
            content={({ active, payload }) =>
              active && payload && payload.length > 0 ? (
                <div className="ds-type-caption rounded-ds-sm border border-ds-line bg-ds-surface p-ds-2 text-ds-ink shadow-ds-float">
                  {String(payload[0]?.name)}: {format(Number(payload[0]?.value))}
                </div>
              ) : null
            }
          />
          <Pie
            data={coloured}
            dataKey="value"
            nameKey="label"
            innerRadius="62%"
            outerRadius="88%"
            paddingAngle={1}
            stroke="var(--ds-surface)"
            isAnimationActive={!reduced}
          >
            {coloured.map(d => (
              <Cell key={d.label} fill={d.colour} />
            ))}
          </Pie>
        </PieChart>
      }
    />
  );
}
