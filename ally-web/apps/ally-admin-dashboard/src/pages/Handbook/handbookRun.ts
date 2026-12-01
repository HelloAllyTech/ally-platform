import type {
  HandbookIssue,
  HandbookOverview,
  HandbookRun,
  HandbookRunPhase,
  HandbookVersionRow,
} from "@api";
import { en } from "@constants";

/**
 * Pure rules for updating the handbook (plans/book-ai §10.2, §10.4): which state the Overview is
 * in, what each quality-check code and stop reason says, the phase steps, and money. No React, so
 * every word can be tested on its own.
 */

/** Every quality-check code the engine can hold a version for (CONTRACT "Engine behaviour"). */
export const GATE_CODES = [
  "diagram_broken",
  "diagram_alt_missing",
  "dead_link",
  "word_count",
  "missing_in_short",
  "missing_takeaways",
  "copy_overlap",
  "source_reference",
  "views_format",
  "raw_html",
  "ia_limits",
  "cycle",
  "too_few_key_points",
  "missing_chapter",
] as const;

/** One plain sentence for a quality-check problem. An unknown code still gets a calm line. */
export const gateSentence = (code: string): string => {
  const words = en.handbook.gates as Record<string, string>;
  return (GATE_CODES as readonly string[]).includes(code) ? words[code] : words.fallback;
};

/** Why an update stopped with `failed` (CONTRACT `Run.errorCode`), as a headline. */
export const failureHeadline = (code: string | null): string => {
  const copy = en.handbook.overview.failed;
  switch (code) {
    case "processing_failed":
      return copy.processing_failed;
    case "model_output_unusable":
      return copy.model_output_unusable;
    case "no_material":
      return copy.no_material;
    default:
      return copy.fallback;
  }
};

/**
 * What the Overview shows. The server's `state` decides, with two corrections the screen makes for
 * itself:
 * - An update that is running, stopped, failed or held wins over "reading". The server ranks
 *   documents being read first, so adding a file during an update would otherwise hide the
 *   update's progress and its Stop button until the file was read.
 * - Documents exist but none could be read, and nothing is published: `none_ready`, so it never
 *   reads as "up to date".
 *
 * A server from the first release sends no `state`; it is then worked out from the counts.
 */
export type OverviewView =
  | "empty"
  | "reading"
  | "ready_first"
  | "pending"
  | "up_to_date"
  | "running"
  | "paused_cap"
  | "failed"
  | "held"
  | "none_ready";

const RUN_VIEWS = new Set(["running", "paused_cap", "failed", "held"]);

export const overviewView = (overview: HandbookOverview): OverviewView => {
  const runStatus = overview.run?.status;
  if (runStatus && RUN_VIEWS.has(runStatus)) return runStatus as OverviewView;
  const noneReady = overview.documents > 0 && overview.ready === 0 && overview.reading === 0;
  if (overview.state) {
    if (overview.state === "up_to_date" && noneReady && !overview.version) return "none_ready";
    return overview.state;
  }
  if (overview.documents === 0) return "empty";
  if (overview.reading > 0) return "reading";
  if (noneReady) return "none_ready";
  if (overview.pending === 0) return "up_to_date";
  return overview.pending === overview.ready ? "ready_first" : "pending";
};

/** The three-step strip's current step for a view. */
export const stepOf = (view: OverviewView): 1 | 2 | 3 => {
  if (view === "empty" || view === "none_ready") return 1;
  if (view === "reading") return 2;
  return 3;
};

/** The phases in order. A first version also outlines; an update only sorts and rewrites. */
export const phasesFor = (kind: HandbookRun["kind"]): HandbookRunPhase[] =>
  kind === "first"
    ? ["sorting", "outlining", "writing", "checking", "publishing"]
    : ["sorting", "writing", "checking", "publishing"];

export const phaseLabel = (phase: HandbookRunPhase, kind: HandbookRun["kind"]): string => {
  const copy = en.handbook.progress.phases;
  if (phase === "writing") return kind === "first" ? copy.writingFirst : copy.writing;
  return copy[phase];
};

/** `$4.20`; whole amounts without cents (`$10`). */
export const usd = (amount: number): string => {
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

/**
 * `$4–7` (PLAN §10.4): whole dollars, rounded outwards so it never under-promises; cents only when
 * the whole update costs under $2. One figure when the range collapses.
 */
export const usdRange = (low: number, high: number): string => {
  const whole = high >= 2;
  const lo = whole ? Math.floor(low) : Math.floor(low * 100) / 100;
  const hi = whole ? Math.ceil(high) : Math.ceil(high * 100) / 100;
  return lo === hi ? usd(hi) : `${usd(lo)}–${usd(hi).slice(1)}`;
};

/** The server's limits on a spending limit (ally-be `HANDBOOK_CAP_MIN_USD` / `_MAX_USD`). */
export const CAP_MIN_USD = 0.5;
export const CAP_MAX_USD = 1000;

/** Whether a typed spending limit is usable: in range, at most two decimals, above `above`. */
export const capProblem = (value: number | null, above = 0): string | null => {
  const copy = en.handbook.limit;
  if (value === null || Number.isNaN(value)) return copy.invalid;
  if (value < CAP_MIN_USD || value > CAP_MAX_USD) return copy.invalid;
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return copy.invalid;
  if (value <= above) return copy.notAboveSpent(usd(above));
  return null;
};

/** A sensible higher limit to suggest after a stop: half again, and always above what's spent. */
export const suggestRaise = (run: HandbookRun): number => {
  const cap = run.capUsd ?? run.spentUsd;
  const next = Math.max(cap * 1.5, run.spentUsd + 1);
  return Math.min(CAP_MAX_USD, Math.ceil(next));
};

/** Whether an update has spent its whole limit, so continuing needs a higher one. */
export const limitUsedUp = (run: HandbookRun): boolean =>
  run.capUsd !== null && run.spentUsd >= run.capUsd;

/** The chapters an issue list names, once each, in order. Tree-level issues name none. */
export const chaptersInIssues = (issues: HandbookIssue[]): string[] => [
  ...new Set(issues.map(i => i.nodeId).filter((id): id is string => Boolean(id))),
];

/** `+3 new · 22 updated · 1 merged` (PLAN §10.6): only the parts that happened. */
export const summaryLine = (summary: HandbookVersionRow["summary"]): string => {
  const copy = en.handbook.versions.summary;
  const parts = [
    summary.added ? copy.added(summary.added) : null,
    summary.updated ? copy.updated(summary.updated) : null,
    summary.merged ? copy.merged(summary.merged) : null,
    summary.removed ? copy.removed(summary.removed) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : copy.none;
};

/** `3 Dec`. Empty for a date that doesn't parse. */
export const shortDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/**
 * Whether a finished update made no new version: the engine answers `done` with the version that
 * was already live when nothing readers see had changed. That version was published before the
 * update started.
 */
export const madeNoNewVersion = (run: HandbookRun, version: HandbookVersionRow | undefined) =>
  Boolean(
    version?.publishedAt &&
    run.startedAt &&
    new Date(version.publishedAt).getTime() < new Date(run.startedAt).getTime(),
  );
