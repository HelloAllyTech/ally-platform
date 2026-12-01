import { type BookPrefs, DEFAULT_PREFS, SIZES } from "../state/bookLocalState";

export type ResolvedTheme = "light" | "sepia" | "dark";

/** "Match my device" follows prefers-color-scheme; sepia is only ever chosen. */
export const resolveTheme = (theme: BookPrefs["theme"], systemDark: boolean): ResolvedTheme =>
  theme === "system" ? (systemDark ? "dark" : "light") : theme;

/**
 * Everything the reading surface needs to apply the Aa panel: data attributes on
 * the theme island plus the custom properties book.css reads. Sizes are in rem so
 * the browser's own font-size setting still scales the text (PLAN §9.6).
 */
export const prefsToIsland = (
  prefs: BookPrefs,
  systemDark: boolean,
): { attrs: Record<string, string>; style: Record<string, string> } => ({
  attrs: {
    "data-reader-theme": resolveTheme(prefs.theme, systemDark),
    "data-reader-font": prefs.font,
    "data-reader-width": prefs.width,
    "data-reader-spacing": prefs.spacing,
    "data-reader-depth": prefs.depth,
  },
  style: { "--reader-size": `${prefs.size / 16}rem` },
});

export type PresetId = "comfortable" | "large" | "distractionFree";

/** Presets touch reading comfort only; theme stays the reader's (or the device's). */
export const PRESETS: Record<PresetId, Omit<BookPrefs, "theme" | "navCollapsed">> = {
  comfortable: {
    size: DEFAULT_PREFS.size,
    font: DEFAULT_PREFS.font,
    depth: DEFAULT_PREFS.depth,
    width: DEFAULT_PREFS.width,
    spacing: DEFAULT_PREFS.spacing,
  },
  large: { size: 24, font: "hyperlegible", depth: "full", width: "comfortable", spacing: "airy" },
  distractionFree: {
    size: 20,
    font: "serif",
    depth: "essentials",
    width: "narrow",
    spacing: "airy",
  },
};

export const activePreset = (prefs: BookPrefs): PresetId | null => {
  for (const [id, preset] of Object.entries(PRESETS) as [PresetId, (typeof PRESETS)[PresetId]][]) {
    if ((Object.keys(preset) as (keyof typeof preset)[]).every(k => prefs[k] === preset[k]))
      return id;
  }
  return null;
};

export const stepSize = (size: BookPrefs["size"], delta: -1 | 1): BookPrefs["size"] => {
  const i = SIZES.indexOf(size);
  return SIZES[Math.max(0, Math.min(SIZES.length - 1, i + delta))];
};

/**
 * Reading time for the depth the reader has chosen. The API gives minutes for the
 * whole chapter; Essentials folds the Going deeper parts away, so their share of
 * the words comes off. Never below one minute.
 */
export const readingMinutesForDepth = (
  fullMinutes: number,
  words: { total: number; deeper: number },
  depth: BookPrefs["depth"],
): number => {
  if (depth === "full" || words.total <= 0 || words.deeper <= 0) return Math.max(1, fullMinutes);
  const share = Math.max(0, words.total - words.deeper) / words.total;
  return Math.max(1, Math.round(fullMinutes * share));
};
