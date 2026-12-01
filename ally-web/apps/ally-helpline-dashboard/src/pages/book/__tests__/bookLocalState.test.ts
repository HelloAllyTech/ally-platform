import { describe, expect, it } from "vitest";

import {
  bookReducer,
  completedCount,
  DEFAULT_PREFS,
  emptyState,
  loadState,
  normaliseState,
  saveState,
  type StorageLike,
  storageKey,
} from "../state/bookLocalState";

const memory = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: k => void data.delete(k),
  };
};

describe("reader local state — CONTRACT shape and key", () => {
  it("uses ally.book.<slug>.v2, and reads a v1 value once when there is no v2", () => {
    expect(storageKey("ai")).toBe("ally.book.ai.v2");
    const s = memory();
    s.data.set(
      "ally.book.ai.v1",
      JSON.stringify({ prefs: { size: 22 }, progress: { c1: { readRevision: 1, readAt: "t" } } }),
    );
    const loaded = loadState("ai", s);
    expect(loaded.state.prefs.size).toBe(22);
    expect(loaded.state.progress.c1.readRevision).toBe(1);
    // The v1 value is left alone (an older build may still read it).
    expect(s.data.get("ally.book.ai.v1")).toBeDefined();
    // And once a v2 value exists it wins.
    s.data.set("ally.book.ai.v2", JSON.stringify({ prefs: { size: 16 }, progress: {} }));
    expect(loadState("ai", s).state.prefs.size).toBe(16);
  });

  it("round-trips through storage", () => {
    const s = memory();
    const state = bookReducer(emptyState(), {
      type: "markRead",
      chapterId: "c1",
      revision: 2,
      at: "2026-12-01",
    });
    expect(saveState("ai", state, s)).toBe(true);
    expect(JSON.parse(s.data.get("ally.book.ai.v2")!)).toEqual({
      prefs: DEFAULT_PREFS,
      progress: { c1: { readRevision: 2, readAt: "2026-12-01" } },
    });
    expect(loadState("ai", s)).toEqual({ state, available: true });
  });

  it("storage that throws on write is reported unavailable, and reading still works", () => {
    const s: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("QuotaExceededError");
      },
      removeItem: () => undefined,
    };
    const loaded = loadState("ai", s);
    expect(loaded.available).toBe(false);
    expect(loaded.state).toEqual(emptyState());
    expect(saveState("ai", loaded.state, s)).toBe(false);
  });

  it("no storage at all (access threw) → defaults, unavailable", () => {
    expect(loadState("ai", null)).toEqual({ state: emptyState(), available: false });
    expect(saveState("ai", emptyState(), null)).toBe(false);
  });

  it("corrupt JSON doesn't throw", () => {
    const s = memory();
    s.data.set("ally.book.ai.v2", "{not json");
    expect(loadState("ai", s).state).toEqual(emptyState());
  });

  it("a bad preference falls back alone, keeping progress", () => {
    const state = normaliseState({
      prefs: { theme: "neon", size: 19, font: "sans", depth: "essentials" },
      progress: { c1: { readRevision: 1, readAt: "x" }, bad: { readRevision: "two" } },
      seenLegend: true,
    });
    expect(state.prefs).toEqual({ ...DEFAULT_PREFS, font: "sans", depth: "essentials" });
    expect(Object.keys(state.progress)).toEqual(["c1"]);
    expect(state.seenLegend).toBe(true);
  });
});

describe("reducer", () => {
  it("merges preferences; reset keeps the Contents pane as it was", () => {
    let s = bookReducer(emptyState(), {
      type: "setPrefs",
      prefs: { size: 24, navCollapsed: true },
    });
    expect(s.prefs.size).toBe(24);
    s = bookReducer(s, { type: "resetPrefs" });
    expect(s.prefs).toEqual({ ...DEFAULT_PREFS, navCollapsed: true });
  });

  it("scroll on an unread chapter is kept as readRevision 0 (opened, not read)", () => {
    let s = bookReducer(emptyState(), { type: "scroll", chapterId: "c1", fraction: 0.4567 });
    expect(s.progress.c1).toEqual({ readRevision: 0, readAt: "", scroll: 0.457 });
    expect(completedCount(s)).toBe(0);
    s = bookReducer(s, { type: "markRead", chapterId: "c1", revision: 3, at: "t" });
    expect(s.progress.c1).toEqual({ readRevision: 3, readAt: "t", scroll: 0.457 });
    expect(completedCount(s)).toBe(1);
  });

  it("mark unread undoes read but keeps the place", () => {
    let s = bookReducer(emptyState(), { type: "scroll", chapterId: "c1", fraction: 0.5 });
    s = bookReducer(s, { type: "markRead", chapterId: "c1", revision: 1, at: "t" });
    s = bookReducer(s, { type: "markUnread", chapterId: "c1", at: "t2" });
    // The time is kept (newer than the read) so an account can tell it replaces it.
    expect(s.progress.c1).toEqual({ readRevision: 0, readAt: "t2", scroll: 0.5 });
    expect(bookReducer(s, { type: "markUnread", chapterId: "c1", at: "t3" })).toBe(s);
  });

  it("visit records the chapter to resume; one-time flags stay set", () => {
    let s = bookReducer(emptyState(), { type: "visit", chapterId: "c2", path: "a/b/c", at: "t" });
    expect(s.last).toEqual({ chapterId: "c2", path: "a/b/c", at: "t" });
    s = bookReducer(s, { type: "flag", flag: "signinNudgeDismissed" });
    expect(bookReducer(s, { type: "flag", flag: "signinNudgeDismissed" })).toBe(s);
  });
});
