import type { BugHunterV2Metrics, BugHunterV2Outcome } from "@types";

import { PALETTE } from "./chartKit";

import type { ColorScale } from "./chartScales";

/**
 * Shapes `GET /v1/bug-hunter-approvals/metrics` for Analytics → Bug Agent. Pure, so the
 * labels and arithmetic are tested without rendering a chart.
 */

export const OUTCOME_ORDER: BugHunterV2Outcome[] = [
  "fixMerged",
  "closedByBugHunter",
  "closedAfterReview",
  "waitingOnPerson",
  "stillOpen",
];

export const OUTCOME_LABELS: Record<BugHunterV2Outcome, string> = {
  fixMerged: "Fix merged",
  closedByBugHunter: "Closed by Bug Hunter (not a bug, duplicate)",
  closedAfterReview: "Closed after review",
  waitingOnPerson: "Waiting on a person",
  stillOpen: "Still open",
};

/** Good outcomes in green and teal, a person's attention in orange, the rest quiet. */
export const OUTCOME_SCALE: ColorScale = {
  [OUTCOME_LABELS.fixMerged]: PALETTE.green,
  [OUTCOME_LABELS.closedByBugHunter]: PALETTE.teal,
  [OUTCOME_LABELS.closedAfterReview]: PALETTE.gray,
  [OUTCOME_LABELS.waitingOnPerson]: PALETTE.orange,
  [OUTCOME_LABELS.stillOpen]: PALETTE.lightBlue,
};

export const SOURCE_LABELS: Record<string, string> = {
  reported: "Staff reports",
  error_log: "Production errors",
  ci_failure: "CI failures",
  commit_sweep: "Daily commit sweep",
  issue: "GitHub issues",
  ux_signal: "UX signals",
};

export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;

/** "2026-11-30" → "30 Nov". */
export const weekLabel = (week: string) =>
  new Date(`${week}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export interface StackPoint {
  group: string;
  key: string;
  value: number;
}

type Counts = Record<BugHunterV2Outcome, number>;

const stack = (rows: { key: string; counts: Counts }[]): StackPoint[] =>
  rows.flatMap(({ key, counts }) =>
    OUTCOME_ORDER.map(o => ({ group: OUTCOME_LABELS[o], key, value: counts[o] })),
  );

/** Bugs taken in each week, stacked by where each one stands now. */
export const buildWeeklyOutcomes = (weeks: BugHunterV2Metrics["weeks"]): StackPoint[] =>
  stack(weeks.map(w => ({ key: weekLabel(w.week), counts: w })));

/** Bugs from each source, stacked by outcome. */
export const buildSourceOutcomes = (sources: BugHunterV2Metrics["sources"]): StackPoint[] =>
  stack(sources.map(s => ({ key: sourceLabel(s.source), counts: s })));

export const buildDiagnosisBars = (v: BugHunterV2Metrics["verdicts"]) => [
  { group: "Diagnosis right", value: v.diagnosis.correct },
  { group: "Diagnosis wrong", value: v.diagnosis.wrong },
  { group: "Not a bug", value: v.diagnosis.notABug },
];

export const buildFixBars = (v: BugHunterV2Metrics["verdicts"]) => [
  { group: "Fix worked as is", value: v.fix.worked },
  { group: "Fix needed edits", value: v.fix.neededEdits },
  { group: "Fix wrong", value: v.fix.wrong },
  { group: "No fix to judge", value: v.fix.none },
];

export const DIAGNOSIS_SCALE: ColorScale = {
  "Diagnosis right": PALETTE.green,
  "Diagnosis wrong": PALETTE.red,
  "Not a bug": PALETTE.gray,
};

export const FIX_SCALE: ColorScale = {
  "Fix worked as is": PALETTE.green,
  "Fix needed edits": PALETTE.gold,
  "Fix wrong": PALETTE.red,
  "No fix to judge": PALETTE.gray,
};

export const buildNeedsYouBars = (n: BugHunterV2Metrics["needsYou"]) => [
  { group: "Under 1 day", value: n.buckets.underOneDay },
  { group: "1–3 days", value: n.buckets.oneToThree },
  { group: "3–7 days", value: n.buckets.threeToSeven },
  { group: "Over 7 days", value: n.buckets.overSeven },
];

export const NEEDS_YOU_SCALE: ColorScale = {
  "Under 1 day": PALETTE.cyan,
  "1–3 days": PALETTE.gold,
  "3–7 days": PALETTE.orange,
  "Over 7 days": PALETTE.red,
};

export const buildWeeklyCost = (weeks: BugHunterV2Metrics["weeks"]) =>
  weeks.map(w => ({ group: "Spend", key: weekLabel(w.week), value: w.costUsd }));

/** Share as a whole percent, or null with nothing to divide by. */
export const pct = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 100) : null;

export const formatPct = (p: number | null) => (p == null ? "—" : `${p}%`);

export const formatSeconds = (s: number | null) => {
  if (s == null) return "—";
  if (s < 90) return `${Math.round(s)} s`;
  return formatMinutes(s / 60);
};

export const formatMinutes = (m: number | null) => {
  if (m == null) return "—";
  if (m < 90) return `${Math.round(m)} min`;
  const h = m / 60;
  if (h < 48) return `${Math.round(h * 10) / 10} h`;
  return `${Math.round(h / 24)} days`;
};

export const formatDays = (d: number | null) => {
  if (d == null) return "—";
  if (d < 1) return "under a day";
  return `${Math.round(d)} ${Math.round(d) === 1 ? "day" : "days"}`;
};

export const formatUsd = (n: number | null) =>
  n == null ? "—" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/**
 * Of the PRs a person has decided on, how many were merged. Open PRs are left out: one
 * opened this morning is not a rejection.
 */
export const prMergeRate = (prs: BugHunterV2Metrics["prs"]) =>
  pct(prs.merged, prs.merged + prs.closedUnmerged);

/**
 * Of the diagnoses a person judged right or wrong, the share right. "Not a bug" verdicts
 * are left out: they say the signal was noise, not that Bug Hunter misread a real bug.
 * The verdict chart still shows them.
 */
export const diagnosisJudged = (v: BugHunterV2Metrics["verdicts"]) =>
  v.diagnosis.correct + v.diagnosis.wrong;

export const diagnosisRightRate = (v: BugHunterV2Metrics["verdicts"]) =>
  pct(v.diagnosis.correct, diagnosisJudged(v));
