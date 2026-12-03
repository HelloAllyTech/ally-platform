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
import { botDraftsApi } from "../botDrafts";
import { chatbotsApi } from "../chatbots";

/** FX1 N30 (TF2): after "Publish changes" the home's header kept the old greeting until a reload. */
describe("Publish changes refreshes the assistant home", () => {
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
        const body = request.method === "POST" ? { applied: [], notApplied: [] } : {};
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

  it("refetches the home after the working copy is applied", async () => {
    await dispatch(chatbotsApi.endpoints.getAssistantHome.initiate("bot-1"));
    const before = gets.filter(p => p.includes("bot-1")).length;
    await dispatch(botDraftsApi.endpoints.applyWorkingCopy.initiate({ id: "draft-1" }));
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(gets.filter(p => p.includes("bot-1")).length).toBe(before + 1);
  });
});
