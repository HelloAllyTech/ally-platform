/**
 * The reader's own state — preferences, progress, saved chapters, highlights and
 * notes — kept on this device, and mirrored to the reader's account when they are
 * signed in (see ../sync).
 *
 * Shape and key are fixed by plans/book-ai/CONTRACT.md ("Reader (web)"):
 * `localStorage["ally.book.<slug>.v2"]`. v2 added `bookmarks`, `notes`,
 * `prefsUpdatedAt` and `sync`; every one of them is optional and absent while
 * empty, so a v1 value is a valid v2 value. The v1 key is read once when no v2
 * value exists (and then left alone, so rolling the app back loses nothing).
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

export type NoteKind = "highlight" | "note";
export type NoteStatus = "ok" | "orphaned";
/** A text-quote selector: the passage plus a little text either side of it. Stored verbatim. */
export type NoteAnchor = { exact: string; prefix: string; suffix: string };

/**
 * A highlight or note on this device. `id` is `l-…` until the server has accepted
 * it, then the server's id. `pending` = changed here and not yet confirmed there.
 */
export type LocalNote = {
  id: string;
  chapterId: string;
  /** The chapter revision the passage was last matched against. */
  revision: number;
  kind: NoteKind;
  status: NoteStatus;
  anchor: NoteAnchor;
  body: string | null;
  createdAt: string;
  updatedAt: string;
  pending?: boolean;
};

/**
 * Present once this device has synced with an account. Everything the server has to
 * be told about that is not a plain "last write wins" value waits here until it has
 * been sent, so going offline or closing the tab never loses a change.
 */
export type SyncMeta = {
  /** The account these values belong to (the token's `sub`). */
  userId: string;
  bookmarkAdds?: string[];
  bookmarkRemoves?: string[];
  /** Server note ids deleted here whose DELETE has not gone through yet. */
  noteDeletes?: string[];
};

export type BookLocalState = {
  prefs: BookPrefs;
  progress: Record<string, ChapterProgress>;
  last?: { chapterId: string; path: string; at: string };
  /** Saved chapters (chapter ids), oldest first. */
  bookmarks?: string[];
  notes?: LocalNote[];
  /** When the reader last changed a synced setting on this device (ISO). */
  prefsUpdatedAt?: string;
  sync?: SyncMeta;
  seenLegend?: boolean;
  seenFocusHint?: boolean;
  signinNudgeDismissed?: boolean;
};

export const MAX_NOTES = 1000;
export const MAX_BOOKMARKS = 1000;
/** Server limits, mirrored so the UI can refuse before asking. */
export const NOTE_EXACT_MAX = 300;
export const NOTE_CONTEXT_MAX = 60;
export const NOTE_BODY_MAX = 2000;

export const bookmarksOf = (state: BookLocalState): string[] => state.bookmarks ?? NO_STRINGS;
export const notesOf = (state: BookLocalState): LocalNote[] => state.notes ?? NO_NOTES;
const NO_STRINGS: string[] = [];
const NO_NOTES: LocalNote[] = [];

/** True for an id the server has not issued (created here, not yet accepted). */
export const isLocalNoteId = (id: string): boolean => id.startsWith("l-");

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

export const storageKey = (slug: string): string => `ally.book.${slug}.v2`;
/** The v1 key: read once as a fallback, never written. */
export const legacyStorageKey = (slug: string): string => `ally.book.${slug}.v1`;
export const STORAGE_PREFIX = "ally.book.";

const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/** Any value → valid preferences; each unknown value falls back on its own. */
export const normalisePrefs = (raw: Partial<BookPrefs> | undefined): BookPrefs => {
  const p: Partial<BookPrefs> = raw ?? {};
  return {
    theme: oneOf(THEMES, p.theme, DEFAULT_PREFS.theme),
    size: oneOf(SIZES, p.size, DEFAULT_PREFS.size),
    font: oneOf(FONTS, p.font, DEFAULT_PREFS.font),
    depth: oneOf(DEPTHS, p.depth, DEFAULT_PREFS.depth),
    width: oneOf(WIDTHS, p.width, DEFAULT_PREFS.width),
    spacing: oneOf(SPACINGS, p.spacing, DEFAULT_PREFS.spacing),
    navCollapsed: typeof p.navCollapsed === "boolean" ? p.navCollapsed : false,
  };
};

/**
 * Accepts anything (an older shape, a hand-edited value, junk) and returns a
 * valid state. Unknown values fall back to defaults one field at a time, so a
 * single bad preference never wipes someone's progress.
 */
export const normaliseState = (raw: unknown): BookLocalState => {
  if (!raw || typeof raw !== "object") return emptyState();
  const r = raw as Partial<BookLocalState> & { prefs?: Partial<BookPrefs> };
  const prefs = normalisePrefs(r.prefs);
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
  const bookmarks = cleanIds(r.bookmarks, MAX_BOOKMARKS);
  if (bookmarks.length) state.bookmarks = bookmarks;
  const notes = cleanNotes(r.notes);
  if (notes.length) state.notes = notes;
  if (isIso(r.prefsUpdatedAt)) state.prefsUpdatedAt = r.prefsUpdatedAt;
  const sync = cleanSync(r.sync);
  if (sync) state.sync = sync;
  if (r.seenLegend === true) state.seenLegend = true;
  if (r.seenFocusHint === true) state.seenFocusHint = true;
  if (r.signinNudgeDismissed === true) state.signinNudgeDismissed = true;
  return state;
};

export const isIso = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && !Number.isNaN(Date.parse(v));

const cleanIds = (raw: unknown, max: number): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const v of raw) if (typeof v === "string" && v && seen.size < max) seen.add(v);
  return [...seen];
};

const cleanNotes = (raw: unknown): LocalNote[] => {
  if (!Array.isArray(raw)) return [];
  const out: LocalNote[] = [];
  const seen = new Set<string>();
  for (const n of raw as Partial<LocalNote>[]) {
    if (!n || typeof n !== "object") continue;
    const a = n.anchor;
    if (
      typeof n.id !== "string" ||
      !n.id ||
      seen.has(n.id) ||
      typeof n.chapterId !== "string" ||
      !n.chapterId ||
      (n.kind !== "highlight" && n.kind !== "note") ||
      !a ||
      typeof a.exact !== "string" ||
      !a.exact
    )
      continue;
    seen.add(n.id);
    out.push({
      id: n.id,
      chapterId: n.chapterId,
      revision: typeof n.revision === "number" && n.revision >= 1 ? Math.floor(n.revision) : 1,
      kind: n.kind,
      status: n.status === "orphaned" ? "orphaned" : "ok",
      anchor: {
        exact: a.exact,
        prefix: typeof a.prefix === "string" ? a.prefix : "",
        suffix: typeof a.suffix === "string" ? a.suffix : "",
      },
      body: n.kind === "note" && typeof n.body === "string" ? n.body : null,
      createdAt: typeof n.createdAt === "string" ? n.createdAt : "",
      updatedAt: typeof n.updatedAt === "string" ? n.updatedAt : "",
      ...(n.pending === true ? { pending: true } : {}),
    });
    if (out.length >= MAX_NOTES) break;
  }
  return out;
};

const cleanSync = (raw: unknown): SyncMeta | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<SyncMeta>;
  if (typeof r.userId !== "string" || !r.userId) return undefined;
  const meta: SyncMeta = { userId: r.userId };
  const adds = cleanIds(r.bookmarkAdds, MAX_BOOKMARKS);
  if (adds.length) meta.bookmarkAdds = adds;
  const removes = cleanIds(r.bookmarkRemoves, MAX_BOOKMARKS);
  if (removes.length) meta.bookmarkRemoves = removes;
  const deletes = cleanIds(r.noteDeletes, MAX_NOTES);
  if (deletes.length) meta.noteDeletes = deletes;
  return meta;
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
    const raw = storage.getItem(storageKey(slug)) ?? storage.getItem(legacyStorageKey(slug));
    return { state: raw ? normaliseState(JSON.parse(raw)) : emptyState(), available };
  } catch {
    return { state: emptyState(), available };
  }
};

/**
 * Forgets what a signed-in reader's account had put on this browser (their saved
 * chapters, notes and progress) when they sign out, so the next person on a shared
 * computer doesn't see it. Readings that were never synced — an anonymous reader's
 * own device — are left alone.
 */
export const clearSyncedBookData = (
  storage: StorageLike & { length: number; key: (i: number) => string | null },
): void => {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      let synced = false;
      try {
        synced = !!(JSON.parse(storage.getItem(k) ?? "null") as { sync?: unknown } | null)?.sync;
      } catch {
        synced = false;
      }
      if (synced) storage.removeItem(k);
    }
  } catch {
    // Storage is best-effort everywhere in the reader.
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
  | { type: "setPrefs"; prefs: Partial<BookPrefs>; at?: string }
  | { type: "resetPrefs"; at?: string }
  | { type: "markRead"; chapterId: string; revision: number; at: string }
  | { type: "markUnread"; chapterId: string; at: string }
  | { type: "visit"; chapterId: string; path: string; at: string }
  | { type: "scroll"; chapterId: string; fraction: number }
  | { type: "flag"; flag: "seenLegend" | "seenFocusHint" | "signinNudgeDismissed" }
  | { type: "toggleBookmark"; chapterId: string; on: boolean }
  | { type: "addNote"; note: LocalNote }
  | { type: "editNote"; id: string; body: string | null; at: string }
  | {
      type: "reanchor";
      id: string;
      status: NoteStatus;
      revision: number;
      anchor?: NoteAnchor;
      at: string;
    }
  | { type: "deleteNote"; id: string }
  /** The server accepted a note. `sentUpdatedAt` says which version of it went out. */
  | { type: "noteSynced"; localId: string; sentUpdatedAt: string; note: LocalNote }
  /** The server will never accept this note as it is: keep it here and stop retrying. */
  | { type: "noteRejected"; id: string }
  | { type: "outboxDone"; kind: "bookmarkAdd" | "bookmarkRemove" | "noteDelete"; id: string }
  | { type: "synced"; userId: string }
  /** Fold server data in (see syncMerge). */
  | { type: "apply"; update: (state: BookLocalState) => BookLocalState }
  | { type: "replace"; state: BookLocalState };

/** Settings that sync: any change to one of these is stamped so the newest device wins. */
const touchesSyncedPrefs = (prefs: Partial<BookPrefs>): boolean =>
  Object.keys(prefs).some(k => k !== "navCollapsed");

const without = (list: string[] | undefined, id: string): string[] | undefined => {
  const next = (list ?? []).filter(x => x !== id);
  return next.length ? next : undefined;
};
const withId = (list: string[] | undefined, id: string): string[] =>
  list?.includes(id) ? list : [...(list ?? []), id];

const setSyncList = (
  state: BookLocalState,
  patch: Partial<Pick<SyncMeta, "bookmarkAdds" | "bookmarkRemoves" | "noteDeletes">>,
): BookLocalState => {
  if (!state.sync) return state;
  const sync: SyncMeta = { userId: state.sync.userId, ...state.sync, ...patch };
  for (const k of ["bookmarkAdds", "bookmarkRemoves", "noteDeletes"] as const) {
    if (!sync[k]?.length) delete sync[k];
  }
  return { ...state, sync };
};

const withNotes = (state: BookLocalState, notes: LocalNote[]): BookLocalState => {
  const next = { ...state };
  if (notes.length) next.notes = notes;
  else delete next.notes;
  return next;
};

export const bookReducer = (state: BookLocalState, action: BookAction): BookLocalState => {
  switch (action.type) {
    case "setPrefs":
      return {
        ...state,
        prefs: { ...state.prefs, ...action.prefs },
        ...(touchesSyncedPrefs(action.prefs) && action.at ? { prefsUpdatedAt: action.at } : {}),
      };
    case "resetPrefs":
      // Keep the Contents pane where the reader left it: that's layout, not reading.
      return {
        ...state,
        prefs: { ...DEFAULT_PREFS, navCollapsed: state.prefs.navCollapsed },
        ...(action.at ? { prefsUpdatedAt: action.at } : {}),
      };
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
      // Keep the scroll position; only the "read" part is undone. The time is kept
      // (not blanked) so the account can tell this is newer than the read it replaces.
      return {
        ...state,
        progress: {
          ...state.progress,
          [action.chapterId]: { ...prev, readRevision: 0, readAt: action.at },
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

    case "toggleBookmark": {
      const list = bookmarksOf(state);
      const has = list.includes(action.chapterId);
      if (action.on === has) return state;
      const bookmarks = action.on
        ? [...list, action.chapterId]
        : list.filter(id => id !== action.chapterId);
      if (action.on && list.length >= MAX_BOOKMARKS) return state;
      const next: BookLocalState = { ...state };
      if (bookmarks.length) next.bookmarks = bookmarks;
      else delete next.bookmarks;
      return setSyncList(next, {
        bookmarkAdds: action.on
          ? withId(state.sync?.bookmarkAdds, action.chapterId)
          : without(state.sync?.bookmarkAdds, action.chapterId),
        bookmarkRemoves: action.on
          ? without(state.sync?.bookmarkRemoves, action.chapterId)
          : withId(state.sync?.bookmarkRemoves, action.chapterId),
      });
    }

    case "addNote": {
      const list = notesOf(state);
      if (list.length >= MAX_NOTES || list.some(n => n.id === action.note.id)) return state;
      return withNotes(state, [...list, { ...action.note, pending: true }]);
    }
    case "editNote": {
      const list = notesOf(state);
      if (!list.some(n => n.id === action.id)) return state;
      const body = action.body?.trim() ? action.body : null;
      return withNotes(
        state,
        list.map(n =>
          n.id === action.id
            ? {
                ...n,
                body,
                kind: body === null ? "highlight" : "note",
                updatedAt: action.at,
                pending: true,
              }
            : n,
        ),
      );
    }
    case "reanchor": {
      const list = notesOf(state);
      return withNotes(
        state,
        list.map(n =>
          n.id === action.id
            ? {
                ...n,
                status: action.status,
                revision: Math.max(n.revision, action.revision),
                anchor: action.anchor ?? n.anchor,
                updatedAt: action.at,
                pending: true,
              }
            : n,
        ),
      );
    }
    case "deleteNote": {
      const list = notesOf(state);
      if (!list.some(n => n.id === action.id)) return state;
      const next = withNotes(
        state,
        list.filter(n => n.id !== action.id),
      );
      return isLocalNoteId(action.id)
        ? next
        : setSyncList(next, { noteDeletes: withId(state.sync?.noteDeletes, action.id) });
    }
    case "noteSynced": {
      const list = notesOf(state);
      const local = list.find(n => n.id === action.localId);
      if (!local) return state;
      const unchanged = local.updatedAt === action.sentUpdatedAt;
      const replacement: LocalNote = unchanged
        ? { ...action.note }
        : { ...local, id: action.note.id, createdAt: action.note.createdAt, pending: true };
      if (!replacement.pending) delete replacement.pending;
      return withNotes(
        state,
        list.map(n => (n.id === action.localId ? replacement : n)),
      );
    }
    case "noteRejected": {
      const list = notesOf(state);
      return withNotes(
        state,
        list.map(n => {
          if (n.id !== action.id) return n;
          const unsent = { ...n };
          delete unsent.pending;
          return unsent;
        }),
      );
    }
    case "outboxDone":
      return setSyncList(state, {
        ...(action.kind === "bookmarkAdd" && {
          bookmarkAdds: without(state.sync?.bookmarkAdds, action.id),
        }),
        ...(action.kind === "bookmarkRemove" && {
          bookmarkRemoves: without(state.sync?.bookmarkRemoves, action.id),
        }),
        ...(action.kind === "noteDelete" && {
          noteDeletes: without(state.sync?.noteDeletes, action.id),
        }),
      });
    case "synced":
      return state.sync?.userId === action.userId
        ? state
        : { ...state, sync: { userId: action.userId } };
    case "apply":
      return action.update(state);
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
