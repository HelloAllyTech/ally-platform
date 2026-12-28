/**
 * MESH2 decision 6: the one place the builder's currency lives. Amounts show in dollars, as
 * Credits always has; adding ₹ later means changing this (with a rate), nothing else.
 */
export const CURRENCY = { code: "USD", symbol: "$" } as const;

/** $6.20: two decimals. */
export const usd = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : `${CURRENCY.symbol}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "1 Dec" from YYYY-MM-DD or an ISO time, read in UTC as ally-be counts days. */
export const shortDay = (value: string | null | undefined): string => {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** The smallest amount `money()` writes as a number; below it, "under $0.0001". */
export const SMALLEST_SHOWN = 0.0001;

/**
 * `$20.00`; below a cent, two significant figures ($0.0036, $0.00014), so a small cost never reads
 * as $0.00 or $0.0000; below $0.0001, "under $0.0001" (MESH3-FX E, TEXTS §7 `cost.under`). The one
 * formatter for every estimate and actual cost (parts, the bot, a re-read, a rehearsal).
 */
export const money = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n === 0) return usd(0);
  const size = Math.abs(n);
  if (size < SMALLEST_SHOWN) return `under ${CURRENCY.symbol}${SMALLEST_SHOWN.toFixed(4)}`;
  if (size < 0.01) {
    const digits = Number(n.toPrecision(2));
    return `${CURRENCY.symbol}${digits.toFixed(Math.max(4, -Math.floor(Math.log10(size)) + 1))}`;
  }
  return usd(n);
};

/**
 * FX21 TA-28: the decimals for figures shown side by side (a budget's set aside, used, held and
 * left). Two, as `usd()`; four when any non-zero figure is under a cent, so every figure on the
 * card has the same number of decimals ("Used $0.0157 · Left $0.0043", never "$0.01 · $0.0043").
 */
export const groupDecimals = (values: ReadonlyArray<number | null | undefined>): 2 | 4 =>
  values.some(
    v => v !== null && v !== undefined && Number.isFinite(v) && v !== 0 && Math.abs(v) < 0.01,
  )
    ? 4
    : 2;

/** An amount at a fixed number of decimals: `$0.0200`. A non-zero amount too small for them reads "under $0.0001". */
export const moneyAt = (n: number | null | undefined, decimals: 2 | 4): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const unit = 10 ** -decimals;
  if (n !== 0 && Math.abs(n) < unit / 2) return `under ${CURRENCY.symbol}${unit.toFixed(decimals)}`;
  return `${CURRENCY.symbol}${n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
};

/** Whole units (cents, or ten-thousandths of a dollar) at the given decimals. */
const toUnits = (n: number, decimals: 2 | 4) => Math.round(n * 10 ** decimals + 1e-9);

/**
 * FX21 TA-28: a total split into parts and what is left, written so they add up as shown:
 * every figure at the same decimals, and Left = Total − the parts, as rounded. Left stays at
 * $0 when nothing is left (the server keeps it at zero when spending ran over).
 */
export const moneyBreakdown = (
  total: number,
  parts: ReadonlyArray<number>,
  left: number,
): { total: string; parts: string[]; left: string } => {
  const decimals = groupDecimals([total, ...parts, left]);
  const shownLeft =
    left <= 0
      ? 0
      : Math.max(
          0,
          toUnits(total, decimals) - parts.reduce((sum, p) => sum + toUnits(p, decimals), 0),
        ) /
        10 ** decimals;
  return {
    total: moneyAt(total, decimals),
    parts: parts.map(p => moneyAt(p, decimals)),
    left: moneyAt(shownLeft, decimals),
  };
};

/** A dollar input: null for empty, NaN for text that isn't an amount. */
export const parseDollars = (raw: string): number | null => {
  let text = raw.trim();
  if (text.startsWith(CURRENCY.symbol)) text = text.slice(CURRENCY.symbol.length);
  if (text === "") return null;
  return /^-?\d+(\.\d{1,6})?$/.test(text) ? Number(text) : Number.NaN;
};

/** MESH2: ally-be sends wallet amounts in micros (millionths of a dollar). */
export const fromMicros = (micros: number | null | undefined): number | null =>
  micros === null || micros === undefined ? null : micros / 1_000_000;

/** `money()` for an amount in micros. */
export const moneyMicros = (micros: number | null | undefined): string => money(fromMicros(micros));

/** "1 bot", "2 bots": English plural rules from the count (MESH3-FX E). */
const RULES = new Intl.PluralRules("en-US");
export const plural = (n: number, forms: { one: string; other: string }): string =>
  (RULES.select(n) === "one" ? forms.one : forms.other).replace("{n}", n.toLocaleString("en-US"));
