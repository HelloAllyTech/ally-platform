/** $6.20: two decimals. */
export const usd = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "1 Dec" from YYYY-MM-DD or an ISO time, read in UTC as ally-be counts days. */
export const shortDay = (value: string | null | undefined): string => {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** `$20.00`; small amounts keep four decimals so $0.0043 doesn't read as $0.00. */
export const money = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n !== 0 && Math.abs(n) < 0.01) return `$${n.toFixed(4)}`;
  return usd(n);
};

/** A dollar input: null for empty, NaN for text that isn't an amount. */
export const parseDollars = (raw: string): number | null => {
  const text = raw.trim().replace(/^\$/, "");
  if (text === "") return null;
  return /^-?\d+(\.\d{1,6})?$/.test(text) ? Number(text) : Number.NaN;
};
