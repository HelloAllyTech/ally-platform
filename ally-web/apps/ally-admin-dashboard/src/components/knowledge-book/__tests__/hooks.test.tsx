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
  it("is on when the assistant says its knowledge book is on", () => {
    book.chatbot.data = { id: "b", knowledgeBook: true };
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current).toMatchObject({
      enabled: true,
      off: false,
    });
  });

  it("is off when the assistant says it is off, or an older ally-be leaves the field out", () => {
    book.chatbot.data = { id: "b", knowledgeBook: false };
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current).toMatchObject({
      enabled: false,
      off: true,
    });
    book.chatbot.data = { id: "b" };
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current.off).toBe(true);
  });

  it("is not confirmed while loading, or after a failed read, so the old screens stay", () => {
    book.chatbot.isLoading = true;
    expect(renderHook(() => useKnowledgeBookEnabled("b")).result.current).toMatchObject({
      enabled: false,
      loading: true,
      off: false,
    });
    book.chatbot = { data: undefined, isLoading: false, isError: true };
    const state = renderHook(() => useKnowledgeBookEnabled("b")).result.current;
    expect(state.enabled).toBe(false);
    expect(state.off).toBe(false);
  });

  it("never asks the book routes whether the book is on", () => {
    book.chatbot.data = { id: "b", knowledgeBook: false };
    renderHook(() => useKnowledgeBookEnabled("b"));
    expect(book.chapterReads).toBe(0);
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
