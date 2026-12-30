import { ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

import { Maximize } from "@icons";

import {
  Button,
  Card,
  InlineMessage,
  Select,
  Skeleton,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { AnalyticsGrain } from "@types";

import { GROUPING_LABEL } from "./analyticsGrouping";
import { CONTEXT, ColorScale, PALETTE, formatDelta } from "./chartScales";

/**
 * Shared analytics chart kit — the single source of truth for how charts in the
 * analytics dashboard look and behave. Use {@link ChartCard} to wrap every chart
 * (title/caption/source + loading/error/empty/thin-data handling), and the props
 * builders in ./chartProps (re-exported here) to draw design-system charts.
 *
 * The builders deliberately make the honest choice the easy one:
 *  - `colorScale` is REQUIRED, so a colour always has a meaning. Single-measure
 *    charts pass `single(label)`.
 *  - Time series use `timeBarProps` / `lineProps` (x = `key`); only genuinely
 *    categorical comparisons use `barProps` (x = `group`). Mapping a per-bucket
 *    series through `barProps` collapses every bucket onto one x-category.
 *  - Lines are straight. Smoothing invents values between measured points and
 *    glides across gaps in a sparse series with no visual hint that data is missing.
 *  - Any plot whose number of x-axis categories grows with the data goes inside
 *    {@link ScrollableChart}, so a long series scrolls sideways instead of
 *    compressing until the tick labels overlap and the bars are a pixel wide.
 */

export const CHART_HEIGHT = "300px";

/** Height for the expanded (dense-tier) view in {@link ChartDetailModal}. */
export const CHART_HEIGHT_EXPANDED = "460px";

/**
 * Minimum sample size before a derived score is shown as a confident number.
 * Below this, surfaces render "not enough data" instead — a mean over a handful
 * of LLM-judged sessions is noise wearing a decimal point.
 *
 * Documented in the wiki (product/data-visualisation.md, principle 4). Change it
 * there and here together.
 */
export const MIN_N_FOR_SCORE = 20;

export * from "./chartProps";
export { PALETTE } from "./chartScales";
export type { ColorScale } from "./chartScales";

/**
 * Whole-number tick values from 0 to `max`, at most `maxTicks` of them.
 *
 * For count axes. A count has no fractional values, so an axis that offers them
 * is inviting the reader to read one — and on the small ranges these charts
 * often have (three learners, two orgs), D3's default subdivision
 * produces nothing but fractions. Always spans zero, and always includes `max`
 * so the tallest bar has a labelled tick to sit against.
 */
export const integerTickValues = (max: number, maxTicks = 8): number[] => {
  const top = Math.max(1, Math.ceil(max));
  const step = Math.max(1, Math.ceil(top / maxTicks));
  const values: number[] = [];
  for (let v = 0; v <= top; v += step) values.push(v);
  if (values[values.length - 1] !== top) values.push(top);
  return values;
};

/** One-measure colour scale: the chart's single series in the focal accent. */
export const single = (label: string, color: string = PALETTE.blue): ColorScale => ({
  [label]: color,
});

/** Grey a series that is context rather than subject (§8.2). */
export const context = (label: string): ColorScale => ({ [label]: CONTEXT.line });

/* -------------------------------------------------------------------------- */
/* Horizontal scrolling                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Minimum horizontal room one x-axis category gets before the plot scrolls
 * instead of compressing.
 *
 * 28px is roughly what a rotated `2026-06-09` tick label needs to stand clear of
 * its neighbours, and enough for a bar to read as a bar. Below that legacy keeps
 * fitting categories in — it never overflows — so fifty days in a half-width card
 * renders as hairline bars under a solid band of overlapping dates, which is the
 * state this constant exists to prevent.
 */
export const MIN_CATEGORY_WIDTH = 28;

/** Width the value axis (title + tick labels) takes before the plot starts. */
const AXIS_GUTTER = 88;

/**
 * Whether {@link ScrollableChart} captions an overflowing plot with its
 * "scroll sideways" note. On by default; a tab that would rather keep its cards
 * to just the plot turns it off for every chart beneath it with a provider,
 * so a card reused on another tab keeps the note there.
 */
export const ScrollNoteContext = createContext(true);

/** The shape {@link ScrollableChart} needs to count a series' x categories. */
type ChartDatum = { key?: string | number | null; group?: string | number | null };

/**
 * Gives a plot the width its x-axis categories actually need, and scrolls the
 * card sideways when that is more than the card has.
 *
 * Wrap every chart whose category count grows with the data — anything bucketed
 * by time, and any categorical axis over an open-ended set (models, orgs). It is
 * a no-op when the categories fit: the inner `min-width` only exceeds the
 * container once there are enough of them, so a chart with six bars is untouched
 * and no scrollbar appears.
 *
 * The value axis stays pinned while the plot scrolls — see {@link PinnedValueAxis}.
 * Part of the range is off-screen, and the note below the plot says so: a plot
 * cut off at the card edge with no caption reads as the whole series. A tab can
 * drop the note with {@link ScrollNoteContext}; the pinned axis and tab stop stay.
 *
 * The alternative — thinning ticks to every nth label — keeps everything in view
 * but shrinks the marks themselves, and a chart whose bars are narrower than the
 * gap between them stops being readable at any tick density.
 */
export const ScrollableChart = ({
  data,
  on = "key",
  minCategoryWidth = MIN_CATEGORY_WIDTH,
  children,
}: {
  /** The series being plotted — the same array handed to the chart. */
  data: readonly ChartDatum[];
  /** Which field the x-axis maps to: `key` for time buckets, `group` for
   *  {@link barOpts}-style categorical bars. */
  on?: "key" | "group";
  minCategoryWidth?: number;
  children: ReactNode;
}) => {
  const scroller = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const showNote = useContext(ScrollNoteContext);

  const categories = useMemo(() => new Set(data.map(d => d[on])).size, [data, on]);
  const minWidth = categories * minCategoryWidth + AXIS_GUTTER;

  // Measured rather than derived from the category count: whether the plot
  // actually overflows depends on the card's width, which changes with the
  // viewport and the grid breakpoint, and the note and the tab stop below must
  // only appear when there is genuinely something out of view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const measure = () => setOverflowing(el.scrollWidth - el.clientWidth > 1);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [minWidth]);

  return (
    <>
      <div className="relative">
        <div
          ref={scroller}
          className="analytics-chart-scroll"
          // Focusable only while it overflows: a scroll container is unreachable by
          // keyboard without a tab stop, and a tab stop on a container with nothing
          // to scroll is just an extra press on the way to the next control.
          {...(overflowing
            ? { tabIndex: 0, role: "group", "aria-label": "Chart, scrollable horizontally" }
            : {})}
        >
          <div style={{ minWidth }}>{children}</div>
        </div>
        {overflowing && <PinnedValueAxis scroller={scroller} />}
      </div>
      {overflowing && showNote && (
        <p className="mt-1 text-xs leading-tight text-typography-500">
          Scroll sideways for the rest of the range.
        </p>
      )}
    </>
  );
};

/** Presentation properties copied inline, since the copy sits outside the legacy system's CSS scope. */
const AXIS_STYLE_PROPS = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "opacity",
  "visibility",
  "display",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
];

/** The first opaque background behind `el`, so the pinned axis hides the plot scrolling under it. */
const backgroundBehind = (el: HTMLElement | null): string => {
  for (let node = el; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor;
    if (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
  }
  return "transparent";
};

/**
 * A pinned copy of the chart's value axis, laid over the left edge of a
 * {@link ScrollableChart} that overflows.
 *
 * Legacy draws the axis and the plot in one SVG, so the real axis cannot be made
 * sticky — it scrolls away with the plot and the reader loses the scale. Instead
 * this clones the legacy system's `g.axis.left` into its own SVG that does not scroll,
 * re-cloning whenever legacy redraws (new data, a resize). It is a read-only
 * picture: `pointer-events: none` lets hover and clicks reach the chart beneath.
 */
const PinnedValueAxis = ({ scroller }: { scroller: React.RefObject<HTMLDivElement> }) => {
  const overlay = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return undefined;
    let frame = 0;

    const draw = () => {
      frame = 0;
      const axis = root.querySelector<SVGGElement>("g.axis.left");
      const frameSvg = axis?.closest("svg.layout-svg-wrapper");
      const box = overlay.current;
      const target = svg.current;
      if (!axis || !frameSvg || !box || !target) return;

      const frameRect = frameSvg.getBoundingClientRect();
      const width = axis.getBoundingClientRect().right - frameRect.left;
      box.style.top = `${frameRect.top - root.getBoundingClientRect().top}px`;
      box.style.width = `${Math.max(0, width)}px`;
      box.style.height = `${frameRect.height}px`;
      box.style.background = backgroundBehind(root);
      target.setAttribute("width", String(Math.max(0, width)));
      target.setAttribute("height", String(frameRect.height));

      const copy = axis.cloneNode(true) as SVGGElement;
      const from = [axis, ...Array.from(axis.querySelectorAll("*"))];
      const to = [copy, ...Array.from(copy.querySelectorAll("*"))];
      from.forEach((el, i) => {
        const computed = getComputedStyle(el);
        const style = (to[i] as SVGElement).style;
        AXIS_STYLE_PROPS.forEach(prop => style.setProperty(prop, computed.getPropertyValue(prop)));
      });
      target.replaceChildren(copy);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    schedule();
    const mutations = new MutationObserver(schedule);
    mutations.observe(root, { subtree: true, childList: true, attributes: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(root);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      mutations.disconnect();
      resize?.disconnect();
    };
  }, [scroller]);

  return (
    <div
      ref={overlay}
      aria-hidden
      className="pointer-events-none absolute left-0 overflow-hidden"
      style={{ top: 0, width: 0, height: 0 }}
    >
      <svg ref={svg} />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Sample-size + provenance helpers                                           */
/* -------------------------------------------------------------------------- */

/** "n = 1,234 sessions" — the denominator, spelled out, on the surface. */
export const formatN = (n: number | null | undefined, unit = ""): string | undefined => {
  if (n === null || n === undefined) return undefined;
  return `n = ${n.toLocaleString()}${unit ? ` ${unit}` : ""}`;
};

/** True when a derived score has too little data behind it to state plainly. */
export const isThinSample = (n: number | null | undefined, minN = MIN_N_FOR_SCORE): boolean =>
  n !== null && n !== undefined && n < minN;

/**
 * Caption fragment naming the full scale a bounded chart is plotted against.
 *
 * Stating the scale is what makes a flat-looking line honest: the reader can see
 * that "barely moves" is a fact about the metric and not a squashed axis, and can
 * tell where on the scale the value actually sits.
 */
export const boundedDomainNote = ([min, max]: [number, number]): string =>
  `Plotted on the full ${min}–${max} scale.`;

/**
 * Build the provenance line every tile carries: what the number is derived from,
 * over what window, from how many observations, as of when.
 *
 * Tiles get screenshotted into decks and read weeks later; a tile without
 * provenance becomes an unanswerable question. This is also what makes an export
 * carry its context.
 */
export const buildSource = ({
  derivation,
  window,
  n,
  nUnit,
  asOf,
  extra,
}: {
  derivation: string;
  window?: string;
  n?: number | null;
  nUnit?: string;
  asOf?: string;
  extra?: string;
}): string =>
  [derivation, window, formatN(n, nUnit), extra, asOf ? `as of ${asOf}` : undefined]
    .filter(Boolean)
    .join(" · ");

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Minimal trend line for a KPI tile. Nulls break the path, so a gap in the
 * series reads as a gap rather than a straight line through missing data.
 *
 * No axes, no labels — this answers "which way is it going", and the tile's
 * value answers "where is it now". Exact values live in the chart below.
 */
export const Sparkline = ({
  values,
  color = PALETTE.blue,
  width = 88,
  height = 24,
  label,
}: {
  values: (number | null)[];
  color?: string;
  width?: number;
  height?: number;
  label?: string;
}) => {
  const present = values.filter((v): v is number => v !== null);
  if (present.length < 2) return null;

  const min = Math.min(...present);
  const max = Math.max(...present);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const y = (v: number) => height - 1 - ((v - min) / span) * (height - 2);

  // Split into contiguous runs so nulls leave visible gaps.
  const runs: string[] = [];
  let current: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (current.length > 1) runs.push(current.join(" "));
      current = [];
      return;
    }
    current.push(`${(i * step).toFixed(1)},${y(v).toFixed(1)}`);
  });
  if (current.length > 1) runs.push(current.join(" "));

  const lastIdx = values.reduce((acc, v, i) => (v !== null ? i : acc), -1);
  const lastVal = lastIdx >= 0 ? values[lastIdx] : null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? "Trend"}
      className="overflow-visible"
    >
      {runs.map(points => (
        <polyline
          key={points}
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ))}
      {lastVal !== null && (
        <circle cx={(lastIdx * step).toFixed(1)} cy={y(lastVal).toFixed(1)} r="2" fill={color} />
      )}
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/* Chart ID badge                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The stable "admin analytics question ID" (e.g. `AAQ-042`) rendered next to a
 * chart's title. Every chart, KPI tile and funnel on the Analytics page carries
 * one; it never changes when a chart is restyled or moved, so it is the handle
 * used to refer to a specific chart in code review, tickets and requests. The
 * canonical id -> chart map is served read-only by ally-be at
 * `GET /v1/analytics/chart-registry` (see its
 * `admin-analytics-chart-registry.constants.ts`).
 *
 * Deliberately quiet: monospace, small, muted, no background — enough to read
 * and copy, not enough to compete with the chart. Click (or Enter/Space) copies
 * the id to the clipboard. `stopPropagation` keeps a click off any surrounding
 * expand/row affordance.
 */
/**
 * Whether chart ids render. The default is true so a chart rendered outside the
 * Analytics page (and every existing chart test) is unchanged; the page turns
 * them off unless the reader asks for them, because an internal handle for
 * quoting a chart is noise to anyone who is just reading it.
 */
export const ChartIdsVisibleContext = createContext(true);

export const ChartIdBadge = ({ id }: { id?: string }) => {
  const [copied, setCopied] = useState(false);
  const visible = useContext(ChartIdsVisibleContext);

  if (!id || !visible) return null;

  const copy = () => {
    navigator.clipboard?.writeText(id).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      },
      () => undefined,
    );
  };

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`Chart ID ${id}, click to copy`}
      title={`Chart ID ${id} — click to copy`}
      onClick={e => {
        e.stopPropagation();
        copy();
      }}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          copy();
        }
      }}
      className="shrink-0 cursor-pointer select-none rounded-sm border border-border-light px-1 py-px font-mono text-xs leading-none text-typography-400 hover:text-typography-700"
    >
      {copied ? "copied" : id}
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* KPI tile                                                                   */
/* -------------------------------------------------------------------------- */

export interface KpiTileProps {
  label: string;
  /**
   * Stable admin analytics question id (e.g. `AAQ-042`). Rendered as a quiet
   * {@link ChartIdBadge} beside the label. See the badge's doc for what it is.
   */
  chartId?: string;
  /**
   * What the number actually measures, in one line — the tile's equivalent of a
   * {@link ChartCard} caption. Rendered on the face of the tile rather than in a
   * tooltip: a definition that only appears on hover never reaches the
   * screenshot that ends up in a board deck.
   */
  description?: string;
  /** Pre-formatted by the caller (locale strings, "%" suffixes, em-dash). */
  value: string;
  /** Sample size behind the value. Rendered as "n = …" under the number. */
  n?: number | null;
  nUnit?: string;
  /** Below this, the tile shows "not enough data" instead of the value. */
  minN?: number;
  /** Change vs the comparison window. Needs `comparisonLabel` to mean anything. */
  delta?: number | null;
  /** e.g. "vs previous 30 days" — a delta without its basis is meaningless. */
  comparisonLabel?: string;
  /** False for metrics where a rise is bad (error rates, latency, cost). */
  higherIsBetter?: boolean;
  deltaSuffix?: string;
  deltaDecimals?: number;
  /** Trend behind the headline number. */
  spark?: (number | null)[];
  loading?: boolean;
  /**
   * A fetch failure, distinct from a legitimate zero/thin sample. Without this,
   * `isLoading` resolving to `false` on error fell through to the value branch
   * and rendered `formatCount(undefined)` as "—" — the same dash used for a
   * real zero, on a screen where the sibling {@link ChartCard} on the *same*
   * query correctly showed a red error banner three lines below it.
   */
  error?: boolean;
  onRetry?: () => void;
}

/**
 * A single KPI stat tile: label, value, sample size, change vs the comparison
 * window with its basis named, and a one-line definition of the metric.
 *
 * The delta carries an arrow as well as a colour so the direction survives
 * greyscale and colour-blindness, and its good/bad sense follows
 * `higherIsBetter` rather than assuming "up is good".
 *
 * The definition sits BELOW the number, not above it: the value is the focal
 * element and prose over the top of it would compete for that. It is still on
 * the face of the tile, because "what is this counting?" is the question a KPI
 * strip most often leaves unanswered.
 */
export const KpiTile = ({
  label,
  chartId,
  description,
  value,
  n,
  nUnit,
  minN,
  delta,
  comparisonLabel,
  higherIsBetter = true,
  deltaSuffix = "",
  deltaDecimals = 1,
  spark,
  loading = false,
  error = false,
  onRetry,
}: KpiTileProps) => {
  const thin = minN !== undefined && isThinSample(n, minN);
  const d = thin
    ? null
    : formatDelta(delta, { higherIsBetter, suffix: deltaSuffix, decimals: deltaDecimals });

  return (
    <div className="analytics-kpi">
      <Card>
        <div className="mb-2 flex items-start justify-between gap-2">
          <p className="text-sm text-typography-600">{label}</p>
          <ChartIdBadge id={chartId} />
        </div>

        {loading ? (
          <div className="analytics-kpi-skeleton">
            <Skeleton block />
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-2">
            <InlineMessage tone="danger" title="Couldn't load">
              There was a problem fetching this number.
            </InlineMessage>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Retry
              </Button>
            )}
          </div>
        ) : thin ? (
          <>
            <p className="text-lg font-medium text-typography-500">Not enough data</p>
            <p className="text-xs text-typography-500 mt-1">
              {formatN(n, nUnit)} · need {minN}
            </p>
          </>
        ) : (
          <>
            {/* Wraps rather than overflows: two-up on a phone, a tile is too
              narrow for a long count beside its sparkline. */}
            <div className="flex flex-wrap items-end justify-between gap-2">
              <p className="min-w-0 break-words text-2xl font-medium text-typography-900 sm:text-3xl">
                {value}
              </p>
              {spark && spark.length > 1 && <Sparkline values={spark} label={`${label} trend`} />}
            </div>
            <div className="mt-1 min-h-4">
              {d && (
                <span className="text-xs font-medium" style={{ color: d.color }}>
                  {d.arrow} {d.label}
                  {comparisonLabel && (
                    <span className="text-typography-500 font-normal"> {comparisonLabel}</span>
                  )}
                </span>
              )}
              {!d && n !== null && n !== undefined && (
                <span className="text-xs text-typography-500">{formatN(n, nUnit)}</span>
              )}
            </div>
          </>
        )}

        {/* Rendered in every state, including loading — it describes the metric,
          not the value, so hiding it until data arrives would only shift the
          layout under the reader. */}
        {description && (
          <p className="mt-2 text-xs leading-snug text-typography-500">{description}</p>
        )}
      </Card>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Grouping picker                                                            */
/* -------------------------------------------------------------------------- */

/**
 * The historical 4-value default — every call site that does not pass its own
 * `options` keeps offering exactly these, unchanged, even though the picker can
 * now accept the full {@link AnalyticsGrain} vocabulary (`GROUPINGS` in
 * ./analyticsGrouping). A chart opts into "quarter"/"allTime" by passing its own
 * `options` explicitly — until it does, it must keep rendering exactly as it
 * does today.
 */
const LEGACY_GROUPING_OPTIONS: AnalyticsGrain[] = ["day", "week", "month", "year"];

/**
 * The per-chart "group by" control, for {@link ChartCard.controls}.
 *
 * Lives on the chart rather than the page because the grain belongs to the
 * question the chart asks — see the header of ./analyticsGrouping. Rendered as a
 * small dropdown rather than a four-way switcher so it stays inside a card
 * header at the narrowest column width the grid produces.
 */
export const GroupingPicker = ({
  id,
  value,
  onChange,
  options = LEGACY_GROUPING_OPTIONS,
}: {
  id: string;
  value: AnalyticsGrain;
  onChange: (grouping: AnalyticsGrain) => void;
  /** Restrict the offered grains where a coarser or finer one is meaningless. */
  options?: AnalyticsGrain[];
}) => {
  const items = options.map(g => ({ value: g, label: GROUPING_LABEL[g] }));
  const selected = items.find(i => i.value === value) ?? items[0];

  return (
    <div className="w-32 shrink-0">
      {/* The chosen grain is the axis title too, so the control repeats it rather than being
          the only place it appears. */}
      <Select
        id={id}
        aria-label="Group by"
        options={items}
        value={selected.value}
        onValueChange={next => onChange(next as AnalyticsGrain)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Chart card                                                                 */
/* -------------------------------------------------------------------------- */

interface ChartCardProps {
  /** Neutral metric name. The finding goes in `takeaway`, computed from the
   *  data — a live tile whose direction changes cannot carry a fixed claim.
   *
   *  ReactNode rather than string so a title can carry an adornment — the help
   *  tooltip that holds a metric's measurement caveats, for instance. Plain
   *  strings still work and remain the common case. */
  title?: React.ReactNode;
  /**
   * Optional help affordance rendered beside the title — typically a
   * {@link Tooltip} wrapping a {@link TooltipIcon} that holds the measurement
   * detail a caption would otherwise spell out inline. Kept separate from
   * `title` so `title` can stay a plain string for the expand button's
   * `iconDescription` and the detail modal.
   */
  titleHelp?: React.ReactNode;
  /**
   * Stable admin analytics question id (e.g. `AAQ-042`). Rendered as a quiet
   * {@link ChartIdBadge} beside the title. See the badge's doc for what it is
   * and where the canonical id -> chart map lives.
   */
  chartId?: string;
  /** Sub-text under the title: what the number means, caveats, denominators. */
  caption?: string;
  /**
   * Fold the meta — `caption`, `source`, and any `metaExtra` — off the card face
   * and into a help tooltip beside the title, leaving just the plot. Keeps a
   * dense chart tab minimal while the detail is still one hover away (and the
   * full provenance still shows in the expanded detail modal). When set, the
   * caller need not also pass `titleHelp`; this builds it.
   */
  collapseMeta?: boolean;
  /**
   * Extra per-chart notes (e.g. a suppression or in-progress footnote) that used
   * to render under the plot. Only shown when `collapseMeta` is set, appended
   * inside the folded tooltip after the caption.
   */
  metaExtra?: ReactNode;
  /**
   * Provenance line: derivation · window · n · as-of. Build it with
   * {@link buildSource}. Every tile should carry one — tiles get exported and
   * screenshotted, and one without provenance is unanswerable later.
   */
  source?: string;
  /** Computed finding, e.g. "↓ 8% vs previous 30 days". */
  takeaway?: ReactNode;
  loading?: boolean;
  error?: boolean;
  /** True when there's no data to show — renders a dashed placeholder. */
  empty?: boolean;
  /** Sample size behind the chart; with `minN`, drives the thin-data state. */
  n?: number | null;
  nUnit?: string;
  minN?: number;
  onRetry?: () => void;
  /**
   * Per-chart controls in the header — a {@link GroupingPicker}, typically.
   * Rendered beside the expand button and left in place through loading, error
   * and empty states: a control that vanishes while its own chart is reloading
   * cannot be used to get out of the state it put the chart in.
   */
  controls?: ReactNode;
  /** Opens the dense-tier view (bigger chart, zoomed axis, table, export). */
  onExpand?: () => void;
  errorTitle?: string;
  errorSubtitle?: string;
  emptyText?: string;
  /** Span 2 columns in a grid (for wide charts). */
  wide?: boolean;
  /**
   * Render without the outer {@link Tile} (a plain `<div>` instead) — for
   * multi-panel layouts that already live inside one shared Tile.
   */
  bare?: boolean;
  height?: string;
  /**
   * Swap the chart body for a {@link KpiTile} — the "All-time" collapse of a
   * per-bucket series into one whole-window number. Purely additive: when
   * omitted, `children` renders exactly as before. Header/caption/controls/
   * source-footer are unaffected either way, so the grain picker does not move
   * when a reader flips a chart to All-time.
   */
  kpi?: KpiTileProps;
  children?: ReactNode;
}

/**
 * One wrapper for every analytics chart: title/caption/takeaway header, the
 * visual field, a provenance footer, and uniform loading, error, empty and
 * thin-data states.
 *
 * Visual weighting follows roughly 12/8/75/5 (title/subtitle/plot/source) — the
 * plot dominates and everything else serves it.
 */
export const ChartCard = ({
  title,
  titleHelp,
  chartId,
  caption,
  collapseMeta = false,
  metaExtra,
  source,
  takeaway,
  loading = false,
  error = false,
  empty = false,
  n,
  nUnit,
  minN,
  onRetry,
  controls,
  onExpand,
  errorTitle = "Couldn't load this chart",
  errorSubtitle = "There was a problem fetching the data.",
  emptyText = "No data for this range",
  wide = false,
  bare = false,
  height = CHART_HEIGHT,
  kpi,
  children,
}: ChartCardProps) => {
  const thin = minN !== undefined && isThinSample(n, minN);

  const visualField = loading ? (
    <div className="analytics-chart-skeleton">
      <Skeleton block />
    </div>
  ) : error ? (
    <div className="flex flex-col items-start gap-4">
      <InlineMessage tone="danger" title={errorTitle}>
        {errorSubtitle}
      </InlineMessage>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  ) : thin ? (
    <div
      className="flex flex-col items-center justify-center gap-1 rounded border border-dashed border-border-light text-center max-sm:px-4"
      style={{ height }}
    >
      <p className="text-sm font-medium text-typography-600">Not enough data to show a trend</p>
      <p className="text-xs text-typography-500">
        {formatN(n, nUnit)} · need at least {minN}
      </p>
    </div>
  ) : empty ? (
    <div
      className="flex items-center justify-center rounded border border-dashed border-border-light text-sm text-typography-500 max-sm:px-4 max-sm:text-center"
      style={{ height }}
    >
      {emptyText}
    </div>
  ) : kpi ? (
    <KpiTile {...kpi} />
  ) : (
    children
  );

  // When collapseMeta is set, the caption, source and any metaExtra come off the
  // card face and into a single help tooltip beside the title. An explicit
  // titleHelp always wins, so a card can still hand-build its own tooltip.
  const folded = collapseMeta && (caption || source || metaExtra);
  const resolvedTitleHelp =
    titleHelp ??
    (folded ? (
      <TooltipProvider>
        <Tooltip
          label={
            <div className="ds-type-caption leading-relaxed">
              {caption && <p>{caption}</p>}
              {metaExtra && <div className={caption ? "mt-2" : undefined}>{metaExtra}</div>}
              {source && <p className="mt-2 text-ds-muted">{source}</p>}
            </div>
          }
        >
          <span className="inline-flex">
            <Button
              variant="ghost"
              size="xs"
              iconOnly
              aria-label={typeof title === "string" ? `About ${title}` : "About this chart"}
              icon={<TooltipIcon />}
            />
          </span>
        </Tooltip>
      </TooltipProvider>
    ) : null);

  const body = (
    <>
      {(title || onExpand || controls || chartId) && (
        // On a phone the controls drop under the title when both do not fit,
        // rather than squeezing the title into a narrow column beside them. The
        // title leaves exactly one icon button's room (3rem), so a lone expand
        // button still sits beside it and anything wider wraps.
        <div className="flex items-start justify-between gap-2 max-sm:flex-wrap">
          <div className="min-w-0 max-sm:basis-[calc(100%_-_3rem)]">
            <div className="flex items-center gap-2">
              {title && (
                /* The native `title` attribute only accepts a string; a node
                   title carries its own affordance (a tooltip) and needs none. */
                <h3
                  className="text-sm font-medium text-typography-900"
                  title={typeof title === "string" ? title : undefined}
                >
                  {title}
                </h3>
              )}
              <ChartIdBadge id={chartId} />
              {resolvedTitleHelp}
            </div>
            {caption && !collapseMeta && <p className="text-xs text-typography-500">{caption}</p>}
          </div>
          <div className="analytics-card-controls ml-auto flex shrink-0 items-start gap-1 max-sm:min-w-0 max-sm:shrink max-sm:flex-wrap max-sm:justify-end">
            {controls}
            {onExpand && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={title ? `Expand ${title}` : "Expand chart"}
                icon={<Maximize aria-hidden />}
                onClick={onExpand}
                iconOnly
              />
            )}
          </div>
        </div>
      )}
      {takeaway && <div className="text-xs font-medium mt-1">{takeaway}</div>}
      <div className="mb-2" />
      {visualField}
      {source && !collapseMeta && (
        <p className="mt-2 text-xs leading-tight text-typography-500">{source}</p>
      )}
    </>
  );

  if (bare) return <div>{body}</div>;
  return (
    <div className={wide ? "xl:col-span-2" : undefined}>
      <Card>{body}</Card>
    </div>
  );
};
