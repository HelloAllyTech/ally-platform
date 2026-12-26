import type {
  ChartPoint,
  ChartSeriesMeta,
  ChartThreshold,
  ChartTone,
  DonutDatum,
} from "@ally-ui-mono/design-system/charts";

/**
 * Turns a Carbon chart's `data` and `options` into the props of the design-system chart that
 * draws the same thing. It exists so the ~260 chart call sites keep their Carbon-shaped props
 * while they draw design-system charts; it goes away when each call site passes library props.
 *
 * What carries over: the data, axis titles, a fixed value range, tick positions, the series
 * colours (nearest design-system colour), the legend, straight or smoothed lines, dots on or off,
 * thresholds, a second value axis and stacked areas in a combo, and the donut's centre label.
 * What does not: Carbon's toolbar, zoom, truncation, and custom tooltip HTML; the library chart
 * has its own tooltip.
 */

export interface CarbonRow {
  group?: string;
  key?: string | number;
  date?: string | number | Date;
  value?: number | null;
  x?: number;
  y?: number | null;
  [field: string]: unknown;
}

interface CarbonAxis {
  mapsTo?: string;
  scaleType?: string;
  title?: string;
  domain?: [number, number];
  ticks?: { values?: number[] };
  thresholds?: Array<{ value: number; label?: string }>;
  correspondingDatasets?: string[];
}

export interface CarbonOptions {
  title?: string;
  height?: string | number;
  axes?: { left?: CarbonAxis; bottom?: CarbonAxis; right?: CarbonAxis };
  color?: { scale?: Record<string, string> };
  legend?: { enabled?: boolean };
  curve?: string;
  points?: { enabled?: boolean };
  comboChartTypes?: Array<{ type: string; correspondingDatasets?: string[] }>;
  donut?: { center?: { label?: string } };
  [option: string]: unknown;
}

/**
 * The design-system colour for a Carbon-era series colour. The adapter holds no colours of its
 * own: each app registers its own palette once (by name, e.g. its blue is the accent), so a
 * series coloured with one of those gets the matching design-system colour. A colour nobody
 * registered falls back to the chart's own colour order.
 */
const toneByColour = new Map<string, ChartTone>();

export const registerChartColours = (colours: Record<string, ChartTone>): void => {
  Object.entries(colours).forEach(([colour, tone]) => toneByColour.set(colour.toLowerCase(), tone));
};

export const toneForColour = (colour: string | undefined): ChartTone | undefined =>
  colour ? toneByColour.get(colour.toLowerCase()) : undefined;

/** `"300px"` or `300` to pixels; anything else (a percentage) is left to the library default. */
export const pixels = (height: string | number | undefined): number | undefined => {
  if (typeof height === "number") return height;
  const m = /^(\d+(?:\.\d+)?)px$/.exec(height ?? "");
  return m ? Number(m[1]) : undefined;
};

const asX = (v: unknown): string | number =>
  v instanceof Date ? v.toISOString() : typeof v === "number" ? v : String(v ?? "");

const thresholdsOf = (axis: CarbonAxis | undefined): ChartThreshold[] | undefined =>
  axis?.thresholds?.map(t => ({ value: t.value, label: t.label }));

const groupsOf = (rows: CarbonRow[]): string[] => [...new Set(rows.map(r => r.group ?? ""))];

const seriesMeta = (
  options: CarbonOptions,
  groups: string[],
  extra: (group: string) => ChartSeriesMeta = () => ({}),
): Record<string, ChartSeriesMeta> => {
  const out: Record<string, ChartSeriesMeta> = {};
  groups.forEach(g => {
    const tone = toneForColour(options.color?.scale?.[g]);
    out[g] = { ...(tone !== undefined ? { tone } : {}), ...extra(g) };
  });
  return out;
};

export interface CartesianTranslation {
  title: string;
  data: ChartPoint[];
  series: Record<string, ChartSeriesMeta>;
  xTitle?: string;
  yTitle?: string;
  yDomain?: [number, number];
  yTicks?: number[];
  thresholds?: ChartThreshold[];
  legend?: boolean;
  height?: number;
}

/**
 * Long-form rows to `{x, y, series}`. The category field is whatever the category axis maps to
 * (`key`, `group`, `date`); a chart whose categories are its groups has no separate series.
 */
export const toPoints = (
  rows: CarbonRow[],
  options: CarbonOptions,
  horizontal: boolean,
): ChartPoint[] => {
  const catAxis = horizontal ? options.axes?.left : options.axes?.bottom;
  const valAxis = horizontal ? options.axes?.bottom : options.axes?.left;
  const catField = catAxis?.mapsTo ?? "key";
  const valField = valAxis?.mapsTo ?? "value";
  const byGroup = catField === "group";
  return rows
    .filter(r => typeof r[valField] === "number")
    .map(r => ({
      x: asX(byGroup ? r.group : (r[catField] ?? r.key ?? r.date)),
      y: r[valField] as number,
      ...(byGroup ? {} : { series: r.group ?? "" }),
    }));
};

export const translateCartesian = (
  rows: CarbonRow[],
  options: CarbonOptions = {},
  horizontal = false,
): CartesianTranslation => {
  const valAxis = horizontal ? options.axes?.bottom : options.axes?.left;
  const catAxis = horizontal ? options.axes?.left : options.axes?.bottom;
  const byGroup = (catAxis?.mapsTo ?? "key") === "group";
  const firstTone = byGroup
    ? toneForColour(Object.values(options.color?.scale ?? {})[0])
    : undefined;
  return {
    title: options.title ?? "Chart",
    data: toPoints(rows, options, horizontal),
    series: byGroup
      ? { "": firstTone !== undefined ? { tone: firstTone, label: valAxis?.title || "Value" } : {} }
      : seriesMeta(options, groupsOf(rows)),
    xTitle: catAxis?.title || undefined,
    yTitle: valAxis?.title || undefined,
    yDomain: valAxis?.domain,
    yTicks: valAxis?.ticks?.values,
    thresholds: thresholdsOf(valAxis),
    legend: options.legend?.enabled,
    height: pixels(options.height),
  };
};

export interface LineTranslation extends CartesianTranslation {
  straight: boolean;
  dots?: boolean;
}

/** A line chart's extras: Carbon draws straight segments unless told to curve. */
export const translateLine = (rows: CarbonRow[], options: CarbonOptions = {}): LineTranslation => ({
  ...translateCartesian(rows, options),
  straight: options.curve ? options.curve === "curveLinear" : true,
  dots: options.points?.enabled,
});

export interface ComboTranslation extends CartesianTranslation {
  yRightTitle?: string;
  yRightTicks?: number[];
  stacked?: boolean;
}

const KIND_BY_TYPE: Record<string, "bar" | "line" | "area"> = {
  "simple-bar": "bar",
  "grouped-bar": "bar",
  "stacked-bar": "bar",
  line: "line",
  scatter: "line",
  area: "area",
  "stacked-area": "area",
};

export const translateCombo = (
  rows: CarbonRow[],
  options: CarbonOptions = {},
): ComboTranslation => {
  const base = translateCartesian(rows, options);
  const kindOf = (g: string): "bar" | "line" | "area" => {
    const t = options.comboChartTypes?.find(c => c.correspondingDatasets?.includes(g));
    return (t && KIND_BY_TYPE[t.type]) || "bar";
  };
  const right = options.axes?.right;
  return {
    ...base,
    series: seriesMeta(options, groupsOf(rows), g => ({
      kind: kindOf(g),
      ...(right?.correspondingDatasets?.includes(g) ? { axis: "right" as const } : {}),
    })),
    yRightTitle: right?.title || undefined,
    yRightTicks: right?.ticks?.values,
    stacked: options.comboChartTypes?.some(c => c.type === "stacked-bar"),
  };
};

export interface ScatterTranslation {
  title: string;
  data: Array<ChartPoint & { x: number }>;
  series: Record<string, ChartSeriesMeta>;
  xTitle?: string;
  yTitle?: string;
  legend?: boolean;
  height?: number;
}

export const translateScatter = (
  rows: CarbonRow[],
  options: CarbonOptions = {},
): ScatterTranslation => ({
  title: options.title ?? "Chart",
  data: rows
    .filter(r => typeof r.x === "number" && typeof r.y === "number")
    .map(r => ({ x: r.x as number, y: r.y as number, series: r.group ?? "" })),
  series: seriesMeta(options, groupsOf(rows)),
  xTitle: options.axes?.bottom?.title || undefined,
  yTitle: options.axes?.left?.title || undefined,
  legend: options.legend?.enabled,
  height: pixels(options.height),
});

export interface DonutTranslation {
  title: string;
  data: DonutDatum[];
  centerLabel?: string;
  height?: number;
}

export const translateDonut = (
  rows: CarbonRow[],
  options: CarbonOptions = {},
): DonutTranslation => ({
  title: options.title ?? "Chart",
  data: rows
    .filter(r => typeof r.value === "number")
    .map(r => {
      const tone = toneForColour(options.color?.scale?.[r.group ?? ""]);
      return {
        label: r.group ?? "",
        value: r.value as number,
        ...(tone !== undefined ? { tone } : {}),
      };
    }),
  centerLabel: options.donut?.center?.label || undefined,
  height: pixels(options.height),
});
