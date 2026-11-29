import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { book } from "./apiMock";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { useKnowledgeBookEnabled, errorMessage, errorStatus, useSeen } = await import("../hooks");

beforeEach(() => {
  book.reset();
  localStorage.clear();
});

describe("useKnowledgeBookEnabled", () => {
  it("is on once the chapters come back", () => {
    book.chapters.data = { chapters: [], unfiled: 0 };
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current).toMatchObject({
      enabled: true,
      off: false,
    });
  });

  it("is off on a 404, which is how ally-be says the book is not switched on", () => {
    book.chapters.error = { status: 404 };
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current).toMatchObject({
      enabled: false,
      off: true,
    });
  });

  it("is not confirmed while loading, or after a server error, so the old screens stay", () => {
    book.chapters.isLoading = true;
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current.enabled).toBe(false);
    book.chapters.isLoading = false;
    book.chapters.error = { status: 500 };
    const state = renderHook(() => useKnowledgeBookEnabled("b")).result.current;
    expect(state.enabled).toBe(false);
    expect(state.off).toBe(false);
  });
});

describe("error helpers", () => {
  it("reads a status and the server's words", () => {
    expect(errorStatus({ status: 409 })).toBe(409);
    expect(errorStatus({ status: "FETCH_ERROR" })).toBeUndefined();
    expect(errorMessage({ data: { message: "Nope" } })).toBe("Nope");
    expect(errorMessage({ data: { message: ["a", "b"] } })).toBe("a b");
    expect(errorMessage({ data: {} })).toBeUndefined();
  });
});

describe("useSeen", () => {
  it("remembers what was looked at, per assistant", () => {
    const first = renderHook(() => useSeen("chapter", "b1"));
    first.result.current.markSeen("c1");
    first.rerender();
    expect(first.result.current.seen.has("c1")).toBe(true);
    expect(renderHook(() => useSeen("chapter", "b2")).result.current.seen.has("c1")).toBe(false);
    expect(renderHook(() => useSeen("chapter", "b1")).result.current.seen.has("c1")).toBe(true);
  });

  it("still works when storage is blocked", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useSeen("chapter", "b3"));
    expect(() => result.current.markSeen("c1")).not.toThrow();
    spy.mockRestore();
  });
});
