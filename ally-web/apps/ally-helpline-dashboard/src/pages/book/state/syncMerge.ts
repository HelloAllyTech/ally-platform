/**
 * Pure rules for folding what the server says into what this device holds
 * (CONTRACT "Reader sync API"). Kept apart from the reducer so each rule can be
 * tested on its own and so no network or storage code is needed to run them.
 *
 * The principle throughout: a change made here and not yet confirmed is never
 * overwritten by an older answer from the server, and nothing is deleted because
 * the server did not mention it unless it is certain to be gone.
 */
import {
  type BookLocalState,
  type BookPrefs,
  type ChapterProgress,
  DEFAULT_PREFS,
  isIso,
  isLocalNoteId,
  type LocalNote,
  MAX_BOOKMARKS,
  MAX_NOTES,
  normalisePrefs,
  notesOf,
} from "./bookLocalState";

import type { ReaderNoteWire, ReaderPrefsWire, ReaderStateWire } from "../types";

/** Settings keys that go to the account. Layout state (the Contents pane) stays on the device. */
export const SYNCED_PREF_KEYS = ["theme", "size", "font", "depth", "width", "spacing"] as const;

export const prefsForSync = (prefs: BookPrefs): ReaderPrefsWire => {
  const out: Record<string, unknown> = {};
  for (const k of SYNCED_PREF_KEYS) out[k] = prefs[k];
  return out as ReaderPrefsWire;
};

/** Only entries that were really read, or really marked unread, at a known time. "Opened" entries stay on the device. */
export const progressForSync = (
  progress: BookLocalState["progress"],
): Record<string, { readRevision: number; readAt: string }> => {
  const out: Record<string, { readRevision: number; readAt: string }> = {};
  for (const [id, p] of Object.entries(progress)) {
    if (isIso(p.readAt)) out[id] = { readRevision: p.readRevision, readAt: p.readAt };
  }
  return out;
};

const time = (iso: string): number => Date.parse(iso);

export type AdoptPayload = {
  prefs: ReaderPrefsWire;
  progress: ReaderStateWire["progress"];
  bookmarks: string[];
  /** The server's last chapter, with a path the caller resolved from the tree (dropped if unknown). */
  last?: { chapterId: string; path: string; at: string };
};

/**
 * Applies the merged state a `PUT /state` answered with. `sentPrefsUpdatedAt` is the
 * timestamp that went out with it: if the reader changed a setting since, theirs is
 * newer than what came back and stays.
 */
export const adoptServerState = (
  state: BookLocalState,
  server: AdoptPayload,
  sentPrefsUpdatedAt: string | undefined,
): BookLocalState => {
  const progress: Record<string, ChapterProgress> = { ...state.progress };
  for (const [id, sp] of Object.entries(server.progress)) {
    const lp = progress[id];
    const localNewer =
      !!lp && isIso(lp.readAt) && isIso(sp.readAt) && time(lp.readAt) > time(sp.readAt);
    if (localNewer) continue;
    progress[id] = {
      readRevision: sp.readRevision,
      readAt: sp.readAt,
      ...(lp?.scroll !== undefined ? { scroll: lp.scroll } : {}),
    };
  }

  const changedSince =
    !!state.prefsUpdatedAt &&
    !!sentPrefsUpdatedAt &&
    time(state.prefsUpdatedAt) > time(sentPrefsUpdatedAt);
  const prefs = changedSince
    ? state.prefs
    : normalisePrefs({ ...state.prefs, ...cleanWirePrefs(server.prefs) });

  const removes = new Set(state.sync?.bookmarkRemoves ?? []);
  const adds = state.sync?.bookmarkAdds ?? [];
  const merged = server.bookmarks.filter(id => !removes.has(id));
  for (const id of adds) if (!merged.includes(id)) merged.push(id);
  const bookmarks = merged.slice(0, MAX_BOOKMARKS);

  const next: BookLocalState = { ...state, prefs, progress };
  if (bookmarks.length) next.bookmarks = bookmarks;
  else delete next.bookmarks;
  if (server.last && (!state.last || time(server.last.at) > time(state.last.at))) {
    next.last = server.last;
  }
  return next;
};

/** A value we don't recognise from the server is dropped, not trusted. */
const cleanWirePrefs = (p: ReaderPrefsWire): Partial<BookPrefs> => {
  const out: Partial<BookPrefs> = {};
  for (const k of SYNCED_PREF_KEYS) {
    const v = p?.[k];
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
};

export const noteFromWire = (n: ReaderNoteWire): LocalNote => ({
  id: n.id,
  chapterId: n.chapterId,
  revision: n.revision,
  kind: n.kind,
  status: n.status,
  anchor: { exact: n.anchor.exact, prefix: n.anchor.prefix ?? "", suffix: n.anchor.suffix ?? "" },
  body: n.kind === "note" ? n.body : null,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

/**
 * Applies the full list from `GET /notes`.
 *  - A server note replaces its local copy unless this device changed it since.
 *  - A note made here and not yet accepted (`l-…`) stays.
 *  - A note this device deleted and whose DELETE is still outstanding is not brought back.
 *  - A note the server no longer has is dropped only if this device holds no unsent change to it.
 *    (The server also leaves out notes on a chapter an editor has hidden; they come back when it does.)
 */
export const adoptServerNotes = (
  state: BookLocalState,
  server: ReaderNoteWire[],
): BookLocalState => {
  const local = notesOf(state);
  const localById = new Map(local.map(n => [n.id, n]));
  const deleting = new Set(state.sync?.noteDeletes ?? []);
  const out: LocalNote[] = [];
  const seen = new Set<string>();
  for (const sn of server) {
    if (deleting.has(sn.id)) continue;
    const ln = localById.get(sn.id);
    out.push(ln?.pending ? ln : noteFromWire(sn));
    seen.add(sn.id);
  }
  for (const ln of local) {
    if (seen.has(ln.id)) continue;
    if (isLocalNoteId(ln.id)) out.push(ln);
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const next: BookLocalState = { ...state };
  const capped = out.slice(0, MAX_NOTES);
  if (capped.length) next.notes = capped;
  else delete next.notes;
  return next;
};

/** What a different account on the same browser should start from: nothing of the last one's. */
export const resetForOtherAccount = (state: BookLocalState): BookLocalState => {
  const next: BookLocalState = {
    prefs: { ...DEFAULT_PREFS, navCollapsed: state.prefs.navCollapsed },
    progress: {},
  };
  if (state.seenLegend) next.seenLegend = true;
  if (state.seenFocusHint) next.seenFocusHint = true;
  if (state.signinNudgeDismissed) next.signinNudgeDismissed = true;
  return next;
};
