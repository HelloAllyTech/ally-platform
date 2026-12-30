/**
 * Small per-browser memory for Roadmap's P4 surfaces: the Claude Code folder, visit counting for the
 * switch-day notices, and which Shipped cards already celebrated. Every read and write is wrapped:
 * a private window or blocked storage gives the defaults, never an error [FP-3131].
 */

const PREFIX = "ally.roadmap.";

export const ROADMAP_STORE_KEYS = {
  claudeCodeFolder: "claudeCodeFolder",
  visits: "visits",
  shortcutsIntroduced: "shortcutsIntroduced",
  celebrated: "celebrated",
  movedBannerDismissed: "movedBannerDismissed",
} as const;

export type RoadmapStoreKey = (typeof ROADMAP_STORE_KEYS)[keyof typeof ROADMAP_STORE_KEYS];

export const readStore = <T>(key: RoadmapStoreKey, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const writeStore = <T>(key: RoadmapStoreKey, value: T): void => {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage unavailable: it lasts until the page closes.
  }
};
