import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks as the sibling api tests.
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import { baseAPI } from "../baseApi";
import { chatbotsApi } from "../chatbots";
import { inboxApi } from "../inbox";

/**
 * RX1 K3: Settings showed memory on while an Inbox opened before the switch still said it was off.
 * The person's memory panel is tagged INBOX, and the memory switch (a home field) never refreshed it.
 */
describe("the memory switch refreshes the Inbox's memory panel", () => {
  let store: ReturnType<typeof configureStore>;
  let gets: string[];

  beforeEach(() => {
    gets = [];
    store = configureStore({
      reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
      middleware: getDefault => getDefault().concat(baseAPI.middleware),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        if (request.method === "GET") gets.push(new URL(request.url).pathname);
        const body =
          request.method === "PATCH" ? { field: "memory", value: { on: true }, version: "v2" } : {};
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dispatch = (action: unknown) => (store.dispatch as (a: unknown) => Promise<any>)(action);

  it("reads the person's memory again after memory is switched", async () => {
    await dispatch(
      inboxApi.endpoints.getPersonMemory.initiate({ chatbotId: "bot-1", contactId: "c-1" }),
    );
    const memoryReads = () => gets.filter(p => p.includes("c-1")).length;
    const before = memoryReads();
    await dispatch(
      chatbotsApi.endpoints.saveHomeField.initiate({
        id: "bot-1",
        field: "memory",
        value: { on: true },
        version: "v1",
      }),
    );
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(memoryReads()).toBe(before + 1);
  });
});
