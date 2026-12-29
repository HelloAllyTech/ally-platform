import { describe, expect, it, vi } from "vitest";

import type { ChatbotDocumentRow } from "../../../types/chatbots";
import { addedSource, waitUntilRead } from "../waitUntilRead";

const row = (over: Partial<ChatbotDocumentRow>): ChatbotDocumentRow => ({
  id: "d1",
  title: "harbour-dental-price-list",
  status: "pending",
  isGlobal: false,
  archived: false,
  private: true,
  updatedAt: "2026-12-29T10:00:00.000Z",
  ...over,
});
const noSleep = () => Promise.resolve();

describe("a document added from the copilot's composer", () => {
  it("is found in the saved list: this bot's own, the newest of that title", () => {
    const rows = [
      row({ id: "old", updatedAt: "2026-12-01T10:00:00.000Z" }),
      row({ id: "new" }),
      row({ id: "shared", private: false, updatedAt: "2026-12-30T10:00:00.000Z" }),
      row({ id: "other", title: "faq" }),
    ];
    expect(addedSource(rows, "harbour-dental-price-list")?.id).toBe("new");
    expect(addedSource(rows, "missing")).toBeNull();
  });

  it("waits until it has been read before the copilot is told", async () => {
    const rows = vi
      .fn()
      .mockResolvedValueOnce([row({ status: "extracting" })])
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([row({ status: "indexing" })])
      .mockResolvedValue([row({ status: "indexed" })]);
    await waitUntilRead(rows, "d1", { everyMs: 1, forMs: 100, sleep: noSleep });
    expect(rows).toHaveBeenCalledTimes(4);
  });

  it.each(["failed", "needs_review"])("stops waiting when it is %s", async status => {
    const rows = vi.fn().mockResolvedValue([row({ status })]);
    await waitUntilRead(rows, "d1", { everyMs: 1, forMs: 100, sleep: noSleep });
    expect(rows).toHaveBeenCalledTimes(1);
  });

  it("stops waiting when it is paused with a reason, or gone", async () => {
    const paused = vi.fn().mockResolvedValue([row({ statusMessage: "Paused: out of credits" })]);
    await waitUntilRead(paused, "d1", { everyMs: 1, forMs: 100, sleep: noSleep });
    expect(paused).toHaveBeenCalledTimes(1);
    const gone = vi.fn().mockResolvedValue([]);
    await waitUntilRead(gone, "d1", { everyMs: 1, forMs: 100, sleep: noSleep });
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("gives up after the limit, so the copilot can say it is still being read", async () => {
    const rows = vi.fn().mockResolvedValue([row({ status: "extracting" })]);
    await waitUntilRead(rows, "d1", { everyMs: 10, forMs: 50, sleep: noSleep });
    expect(rows).toHaveBeenCalledTimes(5);
  });
});
