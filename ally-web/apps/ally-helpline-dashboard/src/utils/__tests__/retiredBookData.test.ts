import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { removeRetiredBookData } from "../retiredBookData";

describe("removeRetiredBookData", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("removes every Handbook key and nothing else", () => {
    localStorage.setItem("ally.book.ai.v1", "{}");
    localStorage.setItem("ally.book.ai.v2", JSON.stringify({ notes: [] }));
    localStorage.setItem("persist:user", "{}");

    removeRetiredBookData();

    expect(Object.keys(localStorage)).toEqual(["persist:user"]);
  });

  it("does not throw when storage is blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(removeRetiredBookData).not.toThrow();
  });
});
