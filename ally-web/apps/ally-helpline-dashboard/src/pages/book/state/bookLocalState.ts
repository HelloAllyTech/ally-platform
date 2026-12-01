/**
 * The reader's own state — preferences and progress — kept on this device only.
 *
 * Shape and key are fixed by plans/book-ai/CONTRACT.md ("Reader (web)"):
 * `localStorage["ally.book.<slug>.v1"]`. Nothing here is ever sent to the server
 * in this phase.
 *
 * Storage can be missing or refuse writes (Safari private mode, a full quota, a
 * locked-down browser). Reading must keep working regardless, so every access is
 * guarded and the reducer stays pure: the provider holds the state in memory and
 * only *tries* to persist it, reporting whether that worked.
 */

export type ThemePref = "system" | "light" | "sepia" | "dark";
export type SizePref = 16 | 18 | 20 | 22 | 24;
export type FontPref = "serif" | "sans" | "hyperlegible" | "dyslexic";
export type DepthPref = "essentials" | "full";
export type WidthPref = "narrow" | "comfortable" | "wide";
export type SpacingPref = "compact" | "comfortable" | "airy";

export type BookPrefs = {
  theme: ThemePref;
  size: SizePref;
  font: FontPref;
  depth: DepthPref;
  width: WidthPref;
  spacing: SpacingPref;
  navCollapsed: boolean;
};

export type ChapterProgress = { readRevision: number; readAt: string; scroll?: number };

export type BookLocalState = {
  prefs: BookPrefs;
  progress: Record<string, ChapterProgress>;
  last?: { chapterId: string; path: string; at: string };
  seenLegend?: boolean;
  seenFocusHint?: boolean;
  signinNudgeDismissed?: boolean;
};

export const SIZES: readonly SizePref[] = [16, 18, 20, 22, 24];
export const THEMES: readonly ThemePref[] = ["system", "light", "sepia", "dark"];
export const FONTS: readonly FontPref[] = ["serif", "sans", "hyperlegible", "dyslexic"];
export const DEPTHS: readonly DepthPref[] = ["essentials", "full"];
export const WIDTHS: readonly WidthPref[] = ["narrow", "comfortable", "wide"];
export const SPACINGS: readonly SpacingPref[] = ["compact", "comfortable", "airy"];

export const DEFAULT_PREFS: BookPrefs = {
  theme: "system",
  size: 18,
  font: "serif",
  depth: "full",
  width: "comfortable",
  spacing: "comfortable",
  navCollapsed: false,
};

export const emptyState = (): BookLocalState => ({ prefs: { ...DEFAULT_PREFS }, progress: {} });

export const storageKey = (slug: string): string => `ally.book.${slug}.v1`;

const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/**
 * Accepts anything (an older shape, a hand-edited value, junk) and returns a
 * valid state. Unknown values fall back to defaults one field at a time, so a
 * single bad preference never wipes someone's progress.
 */
export const normaliseState = (raw: unknown): BookLocalState => {
  if (!raw || typeof raw !== "object") return emptyState();
  const r = raw as Partial<BookLocalState> & { prefs?: Partial<BookPrefs> };
  const p: Partial<BookPrefs> = r.prefs ?? {};
  const prefs: BookPrefs = {
    theme: oneOf(THEMES, p.theme, DEFAULT_PREFS.theme),
    size: oneOf(SIZES, p.size, DEFAULT_PREFS.size),
    font: oneOf(FONTS, p.font, DEFAULT_PREFS.font),
    depth: oneOf(DEPTHS, p.depth, DEFAULT_PREFS.depth),
    width: oneOf(WIDTHS, p.width, DEFAULT_PREFS.width),
    spacing: oneOf(SPACINGS, p.spacing, DEFAULT_PREFS.spacing),
    navCollapsed: typeof p.navCollapsed === "boolean" ? p.navCollapsed : false,
  };
  const progress: Record<string, ChapterProgress> = {};
  if (r.progress && typeof r.progress === "object") {
    for (const [id, entry] of Object.entries(r.progress)) {
      if (entry && typeof entry === "object" && typeof entry.readRevision === "number") {
        progress[id] = {
          readRevision: entry.readRevision,
          readAt: typeof entry.readAt === "string" ? entry.readAt : "",
          ...(typeof entry.scroll === "number" ? { scroll: entry.scroll } : {}),
        };
      }
    }
  }
  const state: BookLocalState = { prefs, progress };
  if (r.last && typeof r.last.chapterId === "string" && typeof r.last.path === "string") {
    state.last = { chapterId: r.last.chapterId, path: r.last.path, at: String(r.last.at ?? "") };
  }
  if (r.seenLegend === true) state.seenLegend = true;
  if (r.seenFocusHint === true) state.seenFocusHint = true;
  if (r.signinNudgeDismissed === true) state.signinNudgeDismissed = true;
  return state;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** `window.localStorage`, or null when touching it throws (some private modes do). */
export const browserStorage = (): StorageLike | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

export type LoadResult = { state: BookLocalState; available: boolean };

/**
 * Reads the saved state and probes whether writes work. A store that reads but
 * refuses writes (iOS private mode used to do exactly this) counts as unavailable.
 */
export const loadState = (slug: string, storage: StorageLike | null): LoadResult => {
  if (!storage) return { state: emptyState(), available: false };
  let available = true;
  try {
    const probe = `${storageKey(slug)}.probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
  } catch {
    available = false;
  }
  try {
    const raw = storage.getItem(storageKey(slug));
    return { state: raw ? normaliseState(JSON.parse(raw)) : emptyState(), available };
  } catch {
    return { state: emptyState(), available };
  }
};

/** Returns false when the write was refused. */
export const saveState = (
  slug: string,
  state: BookLocalState,
  storage: StorageLike | null,
): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(storageKey(slug), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

export type BookAction =
  | { type: "setPrefs"; prefs: Partial<BookPrefs> }
  | { type: "resetPrefs" }
  | { type: "markRead"; chapterId: string; revision: number; at: string }
  | { type: "markUnread"; chapterId: string }
  | { type: "visit"; chapterId: string; path: string; at: string }
  | { type: "scroll"; chapterId: string; fraction: number }
  | { type: "flag"; flag: "seenLegend" | "seenFocusHint" | "signinNudgeDismissed" }
  | { type: "replace"; state: BookLocalState };

export const bookReducer = (state: BookLocalState, action: BookAction): BookLocalState => {
  switch (action.type) {
    case "setPrefs":
      return { ...state, prefs: { ...state.prefs, ...action.prefs } };
    case "resetPrefs":
      // Keep the Contents pane where the reader left it: that's layout, not reading.
      return { ...state, prefs: { ...DEFAULT_PREFS, navCollapsed: state.prefs.navCollapsed } };
    case "markRead": {
      const prev = state.progress[action.chapterId];
      return {
        ...state,
        progress: {
          ...state.progress,
          [action.chapterId]: { ...prev, readRevision: action.revision, readAt: action.at },
        },
      };
    }
    case "markUnread": {
      const prev = state.progress[action.chapterId];
      if (!prev || prev.readRevision === 0) return state;
      // Keep the scroll position; only the "read" part is undone.
      return {
        ...state,
        progress: {
          ...state.progress,
          [action.chapterId]: { ...prev, readRevision: 0, readAt: "" },
        },
      };
    }
    case "visit":
      return { ...state, last: { chapterId: action.chapterId, path: action.path, at: action.at } };
    case "scroll": {
      // Kept on the chapter's progress entry (CONTRACT shape). A chapter opened but
      // not finished gets an entry with readRevision 0 — "not read" — so resume
      // works for the chapter someone is half-way through, which is the usual case.
      const fraction = Math.max(0, Math.min(1, Math.round(action.fraction * 1000) / 1000));
      const prev = state.progress[action.chapterId];
      if (prev?.scroll === fraction) return state;
      return {
        ...state,
        progress: {
          ...state.progress,
          [action.chapterId]: { readRevision: 0, readAt: "", ...prev, scroll: fraction },
        },
      };
    }
    case "flag":
      return state[action.flag] ? state : { ...state, [action.flag]: true };
    case "replace":
      return action.state;
    default:
      return state;
  }
};

/** True when the chapter has been read at some revision. readRevision 0 = opened only. */
export const isRead = (entry: ChapterProgress | undefined): entry is ChapterProgress =>
  !!entry && entry.readRevision > 0;

/** Number of chapters marked read (the sign-in nudge appears after the third). */
export const completedCount = (state: BookLocalState): number =>
  Object.values(state.progress).filter(isRead).length;
