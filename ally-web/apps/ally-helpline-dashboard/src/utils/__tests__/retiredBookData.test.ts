import { beforeEach, describe, expect, it } from "vitest";

import { clearSyncedBookData } from "../retiredBookData";

describe("clearSyncedBookData", () => {
  beforeEach(() => localStorage.clear());

  it("removes every synced copy and nothing else", () => {
    localStorage.setItem("ally.book.ai.v2", JSON.stringify({ sync: { userId: "7" }, notes: [] }));
    localStorage.setItem("ally.book.b.v2", JSON.stringify({ sync: { userId: "7" } }));
    localStorage.setItem("ally.book.local.v2", JSON.stringify({ progress: {} }));
    localStorage.setItem("ally.book.broken.v2", "{not json");
    localStorage.setItem("other", JSON.stringify({ sync: true }));

    clearSyncedBookData(localStorage);

    expect(localStorage.getItem("ally.book.ai.v2")).toBeNull();
    expect(localStorage.getItem("ally.book.b.v2")).toBeNull();
    expect(localStorage.getItem("ally.book.local.v2")).not.toBeNull();
    expect(localStorage.getItem("ally.book.broken.v2")).not.toBeNull();
    expect(localStorage.getItem("other")).not.toBeNull();
  });
});
