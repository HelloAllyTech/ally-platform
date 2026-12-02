import { beforeEach, describe, expect, it } from "vitest";

import { classify, type MeApi, runSync, SyncFailure, syncSignature } from "../sync/engine";
import {
  fixtureAccount,
  fixtureMe,
  fixtureMeBaseQuery,
  resetFixtureMe,
  seedFixtureAccount,
} from "../fixtures/fixtureMeServer";
import {
  type BookAction,
  type BookLocalState,
  bookReducer,
  bookmarksOf,
  emptyState,
  type LocalNote,
  notesOf,
} from "../state/bookLocalState";

import type { FetchArgs } from "@reduxjs/toolkit/query";

const b64 = (o: object) =>
  btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const signInAs = (userId: string) => {
  const jwt = `${b64({ alg: "none" })}.${b64({ sub: userId })}.sig`;
  window.localStorage.setItem("accessToken", jwt);
  window.localStorage.setItem("refreshToken", jwt);
};

/** The engine's API interface, answered by the in-memory fixture, throwing what RTK's unwrap() throws. */
const api: MeApi = (() => {
  const call = async <T>(args: FetchArgs): Promise<T> => {
    const r = await fixtureMeBaseQuery(args);
    if ("error" in r) throw r.error;
    return r.data as T;
  };
  const u = (rest: string) => `/api/v1/books/ai/me${rest}`;
  return {
    syncState: (_s, body) => call({ url: u("/state"), method: "PUT", body }),
    putBookmark: (_s, id) => call({ url: u(`/bookmarks/${id}`), method: "PUT" }),
    deleteBookmark: (_s, id) => call({ url: u(`/bookmarks/${id}`), method: "DELETE" }),
    listNotes: () => call({ url: u("/notes"), method: "GET" }),
    createNote: (_s, body) => call({ url: u("/notes"), method: "POST", body }),
    patchNote: (_s, id, body) => call({ url: u(`/notes/${id}`), method: "PATCH", body }),
    deleteNote: (_s, id) => call({ url: u(`/notes/${id}`), method: "DELETE" }),
  };
})();

const harness = (userId: string, initial: BookLocalState = emptyState()) => {
  let state = initial;
  const dispatch = (a: BookAction) => {
    state = bookReducer(state, a);
  };
  const pass = () =>
    runSync({
      slug: "ai",
      userId,
      api,
      getState: () => state,
      dispatch,
      pathOf: id => (id.startsWith("c-") ? `s/${id}` : undefined),
    });
  return { pass, dispatch, get: () => state };
};

// Relative to now: the server clamps a time in the future, so fixed dates would drift into it.
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const T0 = ago(3);
const T1 = ago(2);
const T2 = ago(1);

const note = (over: Partial<LocalNote> = {}): LocalNote => ({
  id: "l-1",
  chapterId: "c-what-is-ai",
  revision: 1,
  kind: "note",
  status: "ok",
  anchor: { exact: "a passage", prefix: "before ", suffix: " after" },
  body: "my words",
  createdAt: T0,
  updatedAt: T0,
  pending: true,
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
  resetFixtureMe();
});

describe("first sign-in", () => {
  it("uploads what was kept on this device and adopts the merged answer", async () => {
    signInAs("u1");
    let s = emptyState();
    s = bookReducer(s, { type: "markRead", chapterId: "c-what-is-ai", revision: 1, at: T0 });
    s = bookReducer(s, { type: "toggleBookmark", chapterId: "c-tokens", on: true });
    s = bookReducer(s, { type: "setPrefs", prefs: { size: 22 }, at: T0 });
    s = bookReducer(s, { type: "addNote", note: note() });
    const h = harness("u1", s);
    await h.pass();

    const body = fixtureMe.stateBodies[0];
    expect(body.firstSync).toBe(true);
    expect(body.bookmarks).toEqual(["c-tokens"]);
    expect(body.prefs?.size).toBe(22);
    expect(body.prefs).not.toHaveProperty("navCollapsed");
    expect(body.progress).toEqual({ "c-what-is-ai": { readRevision: 1, readAt: T0 } });

    const acct = fixtureAccount("u1")!;
    expect(acct.notes).toHaveLength(1);
    const local = notesOf(h.get())[0];
    expect(local.id).toBe(acct.notes[0].id); // the server's id now
    expect(local.pending).toBeUndefined();
    expect(local.body).toBe("my words");
    expect(h.get().sync).toEqual({ userId: "u1" });
  });

  it("an account that already has data keeps it: progress takes the higher revision, bookmarks union", async () => {
    signInAs("u1");
    seedFixtureAccount("u1", {
      progress: { "c-what-is-ai": { readRevision: 3, readAt: T1 } },
      bookmarks: ["c-data-and-bias"],
      prefs: { theme: "dark" },
      prefsUpdatedAt: T1,
    });
    let s = bookReducer(emptyState(), {
      type: "markRead",
      chapterId: "c-what-is-ai",
      revision: 1,
      at: T0,
    });
    s = bookReducer(s, { type: "toggleBookmark", chapterId: "c-tokens", on: true });
    const h = harness("u1", s);
    await h.pass();
    expect(h.get().progress["c-what-is-ai"].readRevision).toBe(3);
    expect(bookmarksOf(h.get()).sort()).toEqual(["c-data-and-bias", "c-tokens"]);
    expect(h.get().prefs.theme).toBe("dark"); // the account's choice, not this device's default
  });

  it("a device that never changed a setting sends none (its defaults must not stand in for the account's)", async () => {
    signInAs("u1");
    seedFixtureAccount("u1", { prefs: { size: 24 }, prefsUpdatedAt: T1 });
    const h = harness("u1");
    await h.pass();
    expect(fixtureMe.stateBodies[0]).not.toHaveProperty("prefs");
    expect(h.get().prefs.size).toBe(24);
  });
});

describe("later passes", () => {
  it("marking unread sticks (a newer readAt with revision 0), and an older device does not undo it", async () => {
    signInAs("u1");
    let s = bookReducer(emptyState(), {
      type: "markRead",
      chapterId: "c-tokens",
      revision: 1,
      at: T0,
    });
    const h = harness("u1", s);
    await h.pass();
    h.dispatch({ type: "markUnread", chapterId: "c-tokens", at: T2 });
    await h.pass();
    expect(fixtureAccount("u1")!.progress["c-tokens"]).toEqual({ readRevision: 0, readAt: T2 });
    expect(h.get().progress["c-tokens"].readRevision).toBe(0);
    // Another device still has the old read (older time): ignored by the account.
    const other = harness("u1", {
      ...emptyState(),
      sync: { userId: "u1" },
      progress: { "c-tokens": { readRevision: 1, readAt: T0 } },
    });
    await other.pass();
    expect(fixtureAccount("u1")!.progress["c-tokens"].readRevision).toBe(0);
    expect(other.get().progress["c-tokens"].readRevision).toBe(0);
  });

  it("saved chapters added and removed here are sent as they happen, and a removal is not undone by the union", async () => {
    signInAs("u1");
    const h = harness("u1");
    await h.pass();
    h.dispatch({ type: "toggleBookmark", chapterId: "c-tokens", on: true });
    await h.pass();
    expect(fixtureAccount("u1")!.bookmarks).toEqual(["c-tokens"]);
    h.dispatch({ type: "toggleBookmark", chapterId: "c-tokens", on: false });
    await h.pass();
    expect(fixtureAccount("u1")!.bookmarks).toEqual([]);
    expect(bookmarksOf(h.get())).toEqual([]);
    expect(h.get().sync?.bookmarkRemoves).toBeUndefined();
  });

  it("a note edited here is patched, a note deleted here is deleted", async () => {
    signInAs("u1");
    const h = harness("u1", bookReducer(emptyState(), { type: "addNote", note: note() }));
    await h.pass();
    const id = notesOf(h.get())[0].id;
    h.dispatch({ type: "editNote", id, body: "changed words", at: T1 });
    await h.pass();
    expect(fixtureAccount("u1")!.notes[0].body).toBe("changed words");
    h.dispatch({ type: "deleteNote", id });
    expect(h.get().sync?.noteDeletes).toEqual([id]);
    await h.pass();
    expect(fixtureAccount("u1")!.notes).toHaveLength(0);
    expect(notesOf(h.get())).toHaveLength(0);
    expect(h.get().sync?.noteDeletes).toBeUndefined();
  });

  it("notes from another device arrive; a note this device has an unsent edit to is not overwritten", async () => {
    signInAs("u1");
    const h = harness("u1", bookReducer(emptyState(), { type: "addNote", note: note() }));
    await h.pass();
    const mine = notesOf(h.get())[0];
    // Another device adds one.
    fixtureAccount("u1")!.notes.push({
      id: "00000000-0000-4000-8000-0000000000aa",
      chapterId: "c-tokens",
      revision: 1,
      kind: "highlight",
      status: "ok",
      anchor: { exact: "elsewhere", prefix: "", suffix: "" },
      body: null,
      createdAt: T1,
      updatedAt: T1,
    });
    h.dispatch({ type: "editNote", id: mine.id, body: "edited offline", at: T2 });
    fixtureMe.offline = true;
    await expect(h.pass()).rejects.toMatchObject({ kind: "offline" });
    expect(notesOf(h.get()).find(n => n.id === mine.id)?.pending).toBe(true);
    fixtureMe.offline = false;
    await h.pass();
    expect(notesOf(h.get())).toHaveLength(2);
    expect(fixtureAccount("u1")!.notes.find(n => n.id === mine.id)!.body).toBe("edited offline");
  });

  it("a note deleted on another device disappears here", async () => {
    signInAs("u1");
    const h = harness("u1", bookReducer(emptyState(), { type: "addNote", note: note() }));
    await h.pass();
    fixtureAccount("u1")!.notes.length = 0;
    await h.pass();
    expect(notesOf(h.get())).toHaveLength(0);
  });

  it("an orphaned note reaches the account as orphaned, with its words", async () => {
    signInAs("u1");
    const h = harness(
      "u1",
      bookReducer(emptyState(), { type: "addNote", note: note({ status: "orphaned" }) }),
    );
    await h.pass();
    const server = fixtureAccount("u1")!.notes[0];
    expect(server.status).toBe("orphaned");
    expect(server.anchor.exact).toBe("a passage");
    expect(notesOf(h.get())[0].pending).toBeUndefined();
  });

  it("a re-anchor is reported: status, the revision matched, a moved anchor", async () => {
    signInAs("u1");
    const h = harness(
      "u1",
      bookReducer(emptyState(), {
        type: "addNote",
        note: note({ chapterId: "c-how-models-learn" }),
      }),
    );
    await h.pass();
    const id = notesOf(h.get())[0].id;
    h.dispatch({
      type: "reanchor",
      id,
      status: "ok",
      revision: 3,
      anchor: { exact: "a passage, edited", prefix: "", suffix: "" },
      at: T2,
    });
    await h.pass();
    const server = fixtureAccount("u1")!.notes[0];
    expect(server.anchor.exact).toBe("a passage, edited");
    expect(server.revision).toBe(3);
  });

  it("nothing pending and nothing changed: the signature says so", async () => {
    signInAs("u1");
    const h = harness(
      "u1",
      bookReducer(emptyState(), { type: "markRead", chapterId: "c-tokens", revision: 1, at: T0 }),
    );
    await h.pass();
    const sig = syncSignature(h.get());
    h.dispatch({ type: "scroll", chapterId: "c-tokens", fraction: 0.5 }); // device-only
    expect(syncSignature(h.get())).toBe(sig);
  });
});

describe("trouble", () => {
  it("offline: nothing is lost, and the next pass sends it", async () => {
    signInAs("u1");
    const h = harness("u1", bookReducer(emptyState(), { type: "addNote", note: note() }));
    fixtureMe.offline = true;
    await expect(h.pass()).rejects.toMatchObject({ kind: "offline" });
    expect(h.get().sync).toBeUndefined();
    expect(notesOf(h.get())[0]).toMatchObject({ id: "l-1", pending: true });
    fixtureMe.offline = false;
    await h.pass();
    expect(fixtureAccount("u1")!.notes).toHaveLength(1);
  });

  it("a 5xx is 'try later'", async () => {
    signInAs("u1");
    fixtureMe.failNext = 1;
    await expect(harness("u1").pass()).rejects.toMatchObject({ kind: "server" });
  });

  it("a login that is no longer accepted stops the pass as 'auth'", async () => {
    signInAs("u1");
    fixtureMe.expired = true;
    await expect(harness("u1").pass()).rejects.toMatchObject({ kind: "auth" });
  });

  it("a book that isn't live is 'unavailable'", async () => {
    signInAs("u1");
    window.sessionStorage.setItem("ally.book.fixture", "hidden");
    await expect(harness("u1").pass()).rejects.toMatchObject({ kind: "unavailable" });
    window.sessionStorage.clear();
  });

  it("the note cap: reported, and the note stays on this device, unsent but not lost", async () => {
    signInAs("u1");
    fixtureMe.noteLimit = 0;
    const h = harness("u1", bookReducer(emptyState(), { type: "addNote", note: note() }));
    const outcome = await h.pass();
    expect(outcome.limit).toBe("note");
    expect(notesOf(h.get())[0]).toMatchObject({ id: "l-1", pending: true });
  });

  it("the saved-chapter cap: reported, and the chapter stays saved here", async () => {
    signInAs("u1");
    const h = harness("u1");
    await h.pass();
    fixtureMe.bookmarkLimit = 0;
    h.dispatch({ type: "toggleBookmark", chapterId: "c-tokens", on: true });
    const outcome = await h.pass();
    expect(outcome.limit).toBe("bookmark");
    expect(bookmarksOf(h.get())).toEqual(["c-tokens"]);
  });

  it("a note the server will never take is kept here and not retried forever", async () => {
    signInAs("u1");
    const h = harness(
      "u1",
      bookReducer(emptyState(), { type: "addNote", note: note({ chapterId: "c-does-not-exist" }) }),
    );
    await h.pass();
    expect(notesOf(h.get())[0].pending).toBeUndefined();
    expect(notesOf(h.get())[0].body).toBe("my words");
  });

  it("another account on the same browser starts from nothing of the last one's", async () => {
    signInAs("u2");
    const leftBehind: BookLocalState = {
      ...bookReducer(
        bookReducer(emptyState(), { type: "markRead", chapterId: "c-tokens", revision: 1, at: T0 }),
        {
          type: "addNote",
          note: note({ pending: undefined }),
        },
      ),
      bookmarks: ["c-tokens"],
      sync: { userId: "u1" },
    };
    const h = harness("u2", leftBehind);
    await h.pass();
    expect(fixtureAccount("u2")!.notes).toHaveLength(0);
    expect(fixtureAccount("u2")!.bookmarks).toHaveLength(0);
    expect(fixtureMe.stateBodies[0].progress).toEqual({});
    expect(notesOf(h.get())).toHaveLength(0);
    expect(h.get().sync).toEqual({ userId: "u2" });
  });
});

describe("classify", () => {
  it("maps RTK errors to kinds without reading any message text", () => {
    expect(classify({ status: "FETCH_ERROR" }).kind).toBe("offline");
    expect(classify({ status: 401 }).kind).toBe("auth");
    expect(classify({ status: 404, data: { message: "Handbook is not available" } }).kind).toBe(
      "unavailable",
    );
    expect(classify({ status: 404, data: { message: "Note not found" } }).kind).toBe("missing");
    expect(classify({ status: 409, data: { code: "bookmark_limit" } })).toMatchObject({
      kind: "limit",
      limit: "bookmark",
    });
    expect(classify({ status: 429 }).kind).toBe("busy");
    expect(classify({ status: 400 }).kind).toBe("invalid");
    expect(classify({ status: 503 }).kind).toBe("server");
    expect(classify(new SyncFailure("auth")).kind).toBe("auth");
  });
});
