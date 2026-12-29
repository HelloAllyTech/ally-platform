import type { HubBet, HubShelfMetric } from "@api/productHubShelf";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** "45%" or "1,200 minutes": a percent sits on its number. */
export const withUnit = (value: number, unit: string): string => {
  const n = number.format(value);
  return !unit ? n : unit === "%" ? `${n}%` : `${n} ${unit}`;
};

/** A plain day (YYYY-MM-DD) as "31 Mar 2027": the same day in every time zone. */
export const dayLabel = (day: string | null | undefined): string => {
  const d = new Date(`${day ?? ""}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};

/** Today in India as YYYY-MM-DD, the day ally-be measures by. */
export const today = (at = new Date()): string =>
  new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

const stop = (s: string) => s.replace(/[.\s]+$/, "");

/** The bet in one sentence. `short` leaves out the numbers, where they stand beside it. */
export const betSentence = (bet: HubBet, metric: HubShelfMetric, short = false): string => {
  const goes =
    short || bet.from === null || bet.to === null
      ? `“${metric.name}” should go ${metric.direction}`
      : `“${metric.name}” should go from ${withUnit(bet.from, metric.unit)} to ${withUnit(bet.to, metric.unit)}`;
  const by = short ? "" : ` by ${dayLabel(bet.by)}`;
  return `If we build ${stop(bet.build)} for ${stop(bet.who)}, ${goes}${by}, because ${stop(bet.because)}.`;
};

/** A failed check's reason without the names the checks have in code. */
export const plainReason = (reason: string | null): string | null => {
  const said = (reason ?? "")
    .split(/;\s*nobody was asked:/i)[0]
    .replace(/^reviewer said no to [a-z_, ]+[:;.\s-]*/i, "")
    .trim();
  return said ? said[0].toUpperCase() + said.slice(1) : null;
};
