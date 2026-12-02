import { describe, expect, it } from "vitest";

import { toolbarPosition } from "../components/annotations/SelectionToolbar";
import {
  bookReducer,
  clearSyncedBookData,
  emptyState,
  normaliseState,
} from "../state/bookLocalState";

const fakeStorage = (initial: Record<string, string>) => {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe("signing out on a shared computer", () => {
  it("removes what an account synced to this browser, and leaves an anonymous reader's own device alone", () => {
    const s = fakeStorage({
      "ally.book.ai.v2": JSON.stringify({
        prefs: {},
        progress: {},
        sync: { userId: "u1" },
        bookmarks: ["c1"],
      }),
      "ally.book.other.v2": JSON.stringify({ prefs: {}, progress: {} }),
      "ally.book.broken.v2": "{not json",
      unrelated: "keep",
    });
    clearSyncedBookData(s);
    expect([...s.data.keys()].sort()).toEqual([
      "ally.book.broken.v2",
      "ally.book.other.v2",
      "unrelated",
    ]);
  });
});

describe("stored notes are validated, never trusted", () => {
  it("drops malformed notes one at a time and keeps the rest", () => {
    const state = normaliseState({
      prefs: {},
      progress: {},
      notes: [
        { id: "l-1", chapterId: "c", kind: "note", anchor: { exact: "x" }, body: "b" },
        { id: "l-2", chapterId: "c", kind: "weird", anchor: { exact: "x" } },
        { id: "l-3", chapterId: "c", kind: "highlight", anchor: { exact: "" } },
        { id: "l-1", chapterId: "c", kind: "highlight", anchor: { exact: "dup" } },
        "junk",
      ],
      bookmarks: ["a", "a", 7, "b"],
      sync: { userId: "" },
    });
    expect(state.notes).toHaveLength(1);
    expect(state.notes![0]).toMatchObject({ id: "l-1", body: "b", status: "ok", revision: 1 });
    expect(state.bookmarks).toEqual(["a", "b"]);
    expect(state.sync).toBeUndefined();
  });

  it("a highlight never carries note text, even if storage says it does", () => {
    const state = normaliseState({
      notes: [
        { id: "l-1", chapterId: "c", kind: "highlight", anchor: { exact: "x" }, body: "stray" },
      ],
    });
    expect(state.notes![0].body).toBeNull();
  });
});

describe("notes in the reducer", () => {
  it("clearing a note's text turns it back into a plain highlight", () => {
    let s = bookReducer(emptyState(), {
      type: "addNote",
      note: {
        id: "l-1",
        chapterId: "c",
        revision: 1,
        kind: "note",
        status: "ok",
        anchor: { exact: "x", prefix: "", suffix: "" },
        body: "words",
        createdAt: "t",
        updatedAt: "t",
      },
    });
    s = bookReducer(s, { type: "editNote", id: "l-1", body: "   ", at: "t2" });
    expect(s.notes![0]).toMatchObject({ kind: "highlight", body: null, pending: true });
  });

  it("re-anchoring never lowers the revision a note was matched against", () => {
    let s = bookReducer(emptyState(), {
      type: "addNote",
      note: {
        id: "l-1",
        chapterId: "c",
        revision: 5,
        kind: "highlight",
        status: "ok",
        anchor: { exact: "x", prefix: "", suffix: "" },
        body: null,
        createdAt: "t",
        updatedAt: "t",
      },
    });
    s = bookReducer(s, { type: "reanchor", id: "l-1", status: "orphaned", revision: 2, at: "t2" });
    expect(s.notes![0]).toMatchObject({ status: "orphaned", revision: 5 });
  });

  it("saving and unsaving are idempotent", () => {
    let s = bookReducer(emptyState(), { type: "toggleBookmark", chapterId: "c", on: true });
    expect(bookReducer(s, { type: "toggleBookmark", chapterId: "c", on: true })).toBe(s);
    s = bookReducer(s, { type: "toggleBookmark", chapterId: "c", on: false });
    expect(s.bookmarks).toBeUndefined();
  });
});

describe("selection toolbar placement", () => {
  const rect = { top: 400, bottom: 420, left: 100, right: 300 };
  const vp = { width: 400, height: 800 };
  it("pointer: just above the selection", () => {
    const p = toolbarPosition(rect, vp, false);
    expect(p.placement).toBe("above");
    expect(p.top).toBeLessThan(rect.top);
    expect(p.top).toBeGreaterThanOrEqual(rect.top - 44 - 8 - 1);
  });
  it("touch: above the OS selection menu, leaving room for it", () => {
    const p = toolbarPosition(rect, vp, true);
    expect(p.placement).toBe("above");
    expect(p.top + 44).toBeLessThanOrEqual(rect.top - 56); // clear of a ~56px native menu
  });
  it("touch near the top: below the selection, clear of the handles", () => {
    const p = toolbarPosition({ top: 90, bottom: 110, left: 100, right: 300 }, vp, true);
    expect(p.placement).toBe("below");
    expect(p.top).toBeGreaterThan(110);
  });
  it("never leaves the screen sideways", () => {
    const p = toolbarPosition({ top: 400, bottom: 420, left: 0, right: 20 }, vp, false);
    expect(p.left).toBeGreaterThanOrEqual(150 + 8 - 0.001);
    const q = toolbarPosition({ top: 400, bottom: 420, left: 380, right: 400 }, vp, false);
    expect(q.left).toBeLessThanOrEqual(400 - 150 - 8 + 0.001);
  });
});
