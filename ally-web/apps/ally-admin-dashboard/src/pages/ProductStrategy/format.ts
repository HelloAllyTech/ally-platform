import type {
  StrategyChangeNote,
  StrategyDocument,
  StrategyScorePoint,
  StrategyVersionSummary,
} from "@types";

/** "$12.34"; a dash for a missing value. */
export const formatUsd = (value: number | null | undefined): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** 0–1 as a whole percentage. */
export const percentOf = (fraction: number | null | undefined): number =>
  fraction === null || fraction === undefined || !Number.isFinite(fraction)
    ? 0
    : Math.round(Math.min(1, Math.max(0, fraction)) * 100);

/** "4 Dec 2026". */
export const shortDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t)
    ? ""
    : new Date(t).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};

/**
 * What changed since the version the owner last opened: every change note of the versions after
 * it (from the history when it is loaded, else the latest version's own notes). Nothing is marked
 * before the owner's first look, when everything would be new.
 */
export const changesSince = (
  baseline: number | null,
  current: StrategyDocument | null,
  versions: StrategyVersionSummary[] | undefined,
): { keys: Set<string>; notes: StrategyChangeNote[] } => {
  if (baseline === null || !current || current.version <= baseline) {
    return { keys: new Set(), notes: [] };
  }
  const fromHistory = (versions ?? [])
    .filter(v => v.version > baseline && v.version !== current.version)
    .flatMap(v => v.changeSummary ?? []);
  const notes = [...(current.changeSummary ?? []), ...fromHistory];
  return { keys: new Set(notes.map(n => n.sectionKey)), notes };
};

/** Points for a small score line (0–100 on the y axis); null scores are left out. */
export const sparklinePoints = (
  trend: StrategyScorePoint[],
  width: number,
  height: number,
): Array<{ x: number; y: number; point: StrategyScorePoint }> => {
  const scored = trend.filter(
    (p): p is StrategyScorePoint & { score: number } =>
      p.score !== null && Number.isFinite(p.score),
  );
  if (!scored.length) return [];
  const step = scored.length > 1 ? width / (scored.length - 1) : 0;
  return scored.map((point, i) => ({
    x: scored.length > 1 ? i * step : width / 2,
    y: height - (Math.min(100, Math.max(0, point.score)) / 100) * height,
    point,
  }));
};

/** The change in score from the previous scored version, or null with fewer than two. */
export const scoreDelta = (trend: StrategyScorePoint[]): number | null => {
  const scored = trend.filter(p => p.score !== null && Number.isFinite(p.score));
  if (scored.length < 2) return null;
  return Math.round(
    (scored[scored.length - 1].score as number) - (scored[scored.length - 2].score as number),
  );
};
