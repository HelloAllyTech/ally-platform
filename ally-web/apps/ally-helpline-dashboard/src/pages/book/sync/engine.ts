/**
 * One pass of reader sync (CONTRACT "Reader sync API", "Frontend hint").
 *
 * What a pass does, in order:
 *   1. Tells the server about saved chapters added or removed on this device since.
 *   2. `PUT /state` with settings, progress and last chapter. The first pass from a
 *      device that has never synced (`firstSync`) also sends every saved chapter and
 *      all of its progress — the server unions them with what the account has — and
 *      the answer is adopted as the new state.
 *   3. Sends highlights and notes created or changed here, and deletions.
 *   4. Fetches the account's notes and folds them in.
 *
 * Nothing local is thrown away because a call failed: an unsent change stays marked
 * until the server has confirmed it. A failure that says "try later" (offline, 5xx,
 * 429) ends the pass and is reported; a refusal about one item (a note the server
 * will never take) is recorded against that item so it isn't retried forever.
 *
 * The pass is pure of React and of RTK: it talks to `MeApi` and a tiny store handle,
 * so it can be tested against the fixture server or a fake.
 */
import {
  type BookAction,
  type BookLocalState,
  bookmarksOf,
  isIso,
  isLocalNoteId,
  type LocalNote,
  notesOf,
} from "../state/bookLocalState";
import {
  adoptServerNotes,
  adoptServerState,
  noteFromWire,
  prefsForSync,
  progressForSync,
  resetForOtherAccount,
} from "../state/syncMerge";
import {
  type CreateNoteBody,
  NOT_AVAILABLE_MESSAGE,
  type PatchNoteBody,
  type ReaderNoteWire,
  type ReaderStateWire,
  type SyncStateBody,
} from "../types";

export type MeApi = {
  syncState: (slug: string, body: SyncStateBody) => Promise<ReaderStateWire>;
  putBookmark: (slug: string, chapterId: string) => Promise<void>;
  deleteBookmark: (slug: string, chapterId: string) => Promise<void>;
  listNotes: (slug: string) => Promise<{ notes: ReaderNoteWire[] }>;
  createNote: (slug: string, body: CreateNoteBody) => Promise<ReaderNoteWire>;
  patchNote: (slug: string, id: string, body: PatchNoteBody) => Promise<ReaderNoteWire>;
  deleteNote: (slug: string, id: string) => Promise<void>;
};

export type FailureKind =
  | "offline" // no answer at all
  | "server" // 5xx
  | "busy" // 429
  | "auth" // 401: the login is no longer accepted
  | "unavailable" // 404 "Handbook is not available": the book isn't live
  | "missing" // another 404: that chapter or note isn't there (for this reader)
  | "limit" // 409 with a cap code
  | "invalid" // 400
  | "unknown";

export class SyncFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly limit?: "note" | "bookmark",
  ) {
    super(kind);
  }
}

/** Turns whatever RTK threw into a kind. Never reads or keeps a message that could hold note text. */
export const classify = (e: unknown): SyncFailure => {
  if (e instanceof SyncFailure) return e;
  const err = e as { status?: unknown; data?: { message?: unknown; code?: unknown } } | undefined;
  const status = err?.status;
  if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") return new SyncFailure("offline");
  if (typeof status !== "number")
    return new SyncFailure(status === undefined ? "offline" : "unknown");
  if (status === 401) return new SyncFailure("auth");
  if (status === 404)
    return new SyncFailure(
      err?.data?.message === NOT_AVAILABLE_MESSAGE ? "unavailable" : "missing",
    );
  if (status === 409) {
    const code = err?.data?.code;
    return new SyncFailure(
      "limit",
      code === "note_limit" ? "note" : code === "bookmark_limit" ? "bookmark" : undefined,
    );
  }
  if (status === 429) return new SyncFailure("busy");
  if (status === 400 || status === 422) return new SyncFailure("invalid");
  if (status >= 500) return new SyncFailure("server");
  return new SyncFailure("unknown");
};

export type Outcome = { limit?: "note" | "bookmark" };

type Deps = {
  slug: string;
  userId: string;
  api: MeApi;
  getState: () => BookLocalState;
  dispatch: (a: BookAction) => void;
  /** The reader path of a chapter id, or undefined if the chapter isn't in the tree. */
  pathOf: (chapterId: string) => string | undefined;
  now?: () => Date;
};

const MAX_PROGRESS_SENT = 1000;

/** Fatal kinds end the pass; the rest are about one item. */
const isFatal = (k: FailureKind) =>
  k === "offline" ||
  k === "server" ||
  k === "busy" ||
  k === "auth" ||
  k === "unavailable" ||
  k === "unknown";

export const runSync = async (d: Deps): Promise<Outcome> => {
  const { slug, api } = d;
  const outcome: Outcome = {};
  const noteLimit = (f: SyncFailure) => {
    outcome.limit = f.limit ?? "note";
  };

  // A different account was signed in last time on this browser: its data is not this reader's.
  const before = d.getState();
  if (before.sync && before.sync.userId !== d.userId)
    d.dispatch({ type: "apply", update: resetForOtherAccount });
  const first = !d.getState().sync;

  // 1. Saved-chapter changes made since the last pass.
  if (!first) {
    for (const id of d.getState().sync?.bookmarkRemoves ?? []) {
      try {
        await api.deleteBookmark(slug, id);
        d.dispatch({ type: "outboxDone", kind: "bookmarkRemove", id });
      } catch (e) {
        const f = classify(e);
        if (isFatal(f.kind)) throw f;
        d.dispatch({ type: "outboxDone", kind: "bookmarkRemove", id });
      }
    }
    for (const id of d.getState().sync?.bookmarkAdds ?? []) {
      try {
        await api.putBookmark(slug, id);
        d.dispatch({ type: "outboxDone", kind: "bookmarkAdd", id });
      } catch (e) {
        const f = classify(e);
        if (f.kind === "limit") {
          outcome.limit = "bookmark";
          continue; // stays queued; the reader is told
        }
        if (isFatal(f.kind)) throw f;
        // The chapter is gone or refused: nothing to retry.
        d.dispatch({ type: "outboxDone", kind: "bookmarkAdd", id });
      }
    }
  }

  // 2. Settings, progress, last chapter (and, the first time, saved chapters).
  const cur = d.getState();
  const progress = Object.entries(progressForSync(cur.progress))
    .sort((a, b) => (a[1].readAt < b[1].readAt ? 1 : -1))
    .slice(0, MAX_PROGRESS_SENT);
  const body: SyncStateBody = {
    ...(first ? { firstSync: true } : {}),
    progress: Object.fromEntries(progress),
    // A device that never changed a setting says nothing about settings: its
    // defaults must not stand in for the account's choices.
    ...(cur.prefsUpdatedAt
      ? { prefs: prefsForSync(cur.prefs), prefsUpdatedAt: cur.prefsUpdatedAt }
      : {}),
    ...(first ? { bookmarks: bookmarksOf(cur) } : {}),
    ...(cur.last && isIso(cur.last.at)
      ? { last: { chapterId: cur.last.chapterId, at: cur.last.at } }
      : {}),
  };
  let server: ReaderStateWire;
  try {
    server = await api.syncState(slug, body);
  } catch (e) {
    throw classify(e);
  }
  const lastPath = server.last ? d.pathOf(server.last.chapterId) : undefined;
  d.dispatch({
    type: "apply",
    update: s =>
      adoptServerState(
        s,
        {
          prefs: server.prefs ?? {},
          progress: server.progress ?? {},
          bookmarks: server.bookmarks ?? [],
          ...(server.last && lastPath
            ? { last: { chapterId: server.last.chapterId, path: lastPath, at: server.last.at } }
            : {}),
        },
        cur.prefsUpdatedAt,
      ),
  });
  d.dispatch({ type: "synced", userId: d.userId });

  // 3. Notes created or changed here.
  for (const queued of notesOf(d.getState()).filter(n => n.pending)) {
    const n = d.getState().notes?.find(x => x.id === queued.id);
    if (!n?.pending) continue;
    try {
      await pushNote(d, n);
    } catch (e) {
      const f = classify(e);
      if (f.kind === "limit") {
        noteLimit(f);
        continue;
      }
      if (isFatal(f.kind)) throw f;
      // 400 (the server will never take it) or 404 (its chapter isn't visible):
      // keep it on this device, stop retrying.
      d.dispatch({ type: "noteRejected", id: n.id });
    }
  }
  for (const id of d.getState().sync?.noteDeletes ?? []) {
    try {
      await api.deleteNote(slug, id);
    } catch (e) {
      const f = classify(e);
      if (isFatal(f.kind)) throw f;
    }
    d.dispatch({ type: "outboxDone", kind: "noteDelete", id });
  }

  // 4. The account's notes (from other devices, and ours with their new ids).
  let listed: { notes: ReaderNoteWire[] };
  try {
    listed = await api.listNotes(slug);
  } catch (e) {
    throw classify(e);
  }
  d.dispatch({ type: "apply", update: s => adoptServerNotes(s, listed.notes ?? []) });
  return outcome;
};

const pushNote = async (d: Deps, n: LocalNote): Promise<void> => {
  const { slug, api } = d;
  const anchor = { exact: n.anchor.exact, prefix: n.anchor.prefix, suffix: n.anchor.suffix };
  if (isLocalNoteId(n.id)) {
    const created = await api.createNote(slug, {
      chapterId: n.chapterId,
      revision: n.revision,
      kind: n.kind,
      anchor,
      ...(n.kind === "note" && n.body ? { body: n.body } : {}),
    });
    const orphaned = n.status !== "ok";
    // A new note starts as "ok" on the server. If it is already orphaned here the
    // note stays marked as unsent until the server has been told.
    d.dispatch({
      type: "noteSynced",
      localId: n.id,
      sentUpdatedAt: n.updatedAt,
      note: orphaned
        ? { ...noteFromWire(created), status: n.status, revision: n.revision, pending: true }
        : noteFromWire(created),
    });
    if (orphaned) {
      const patched = await api.patchNote(slug, created.id, { status: n.status });
      d.dispatch({
        type: "noteSynced",
        localId: created.id,
        sentUpdatedAt: created.updatedAt,
        note: noteFromWire(patched),
      });
    }
    return;
  }
  const patched = await api.patchNote(slug, n.id, {
    body: n.kind === "note" ? n.body : null,
    status: n.status,
    revision: n.revision,
    anchor,
  });
  d.dispatch({
    type: "noteSynced",
    localId: n.id,
    sentUpdatedAt: n.updatedAt,
    note: noteFromWire(patched),
  });
};

/**
 * What a pass would send, as one string: when it hasn't changed since the last
 * successful pass there is nothing to do. Scroll position is left out on purpose
 * (it changes every second and never leaves the device).
 */
export const syncSignature = (s: BookLocalState): string =>
  JSON.stringify([
    s.sync?.userId ?? null,
    Object.entries(progressForSync(s.progress)).sort(),
    s.prefsUpdatedAt ?? null,
    prefsForSync(s.prefs),
    s.last ? [s.last.chapterId, s.last.at] : null,
    bookmarksOf(s),
    notesOf(s).map(n => [n.id, n.updatedAt, !!n.pending]),
    s.sync?.bookmarkAdds ?? null,
    s.sync?.bookmarkRemoves ?? null,
    s.sync?.noteDeletes ?? null,
  ]);
