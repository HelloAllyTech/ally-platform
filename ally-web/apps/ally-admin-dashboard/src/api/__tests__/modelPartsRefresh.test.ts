import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks as the sibling api tests: baseApi pulls in the real store for its
// 401/403 toasts, and "@constants" reaches "@components" (and through it the "@api" barrel).
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import { assistantCopilotAPI } from "../assistantCopilot";
import { baseAPI } from "../baseApi";
import { userListsApi } from "../userLists";

const BOT = "bot-1";
const PARTS = `/api/v1/chatbots/${BOT}/copilot-models/parts`;

describe("The parts list's counts (S-201)", () => {
  let store: ReturnType<typeof configureStore>;
  let reads: string[];

  beforeEach(() => {
    reads = [];
    store = configureStore({
      reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
      middleware: getDefault => getDefault().concat(baseAPI.middleware),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        if (request.method === "GET") reads.push(url.pathname);
        return new Response(JSON.stringify({}), {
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
  const partsReads = () => reads.filter(p => p === PARTS).length;
  const settle = () => new Promise(resolve => setTimeout(resolve, 50));

  it("are read again when a list is deleted on the Lists screen", async () => {
    const sub = dispatch(assistantCopilotAPI.endpoints.getCopilotModelParts.initiate(BOT));
    await sub;
    expect(partsReads()).toBe(1);
    await dispatch(userListsApi.endpoints.deleteUserList.initiate({ id: BOT, key: "rooms" }));
    await settle();
    expect(partsReads()).toBe(2);
  });

  it("are read again when a Copilot card is answered", async () => {
    const sub = dispatch(assistantCopilotAPI.endpoints.getCopilotModelParts.initiate(BOT));
    await sub;
    await dispatch(
      assistantCopilotAPI.endpoints.answerAssistantCopilotConfirmation.initiate({
        chatbotId: BOT,
        confirmationId: "c-1",
        accept: true,
      }),
    );
    await settle();
    expect(partsReads()).toBe(2);
  });

  it("let the Lists screen read its lists again when a Copilot card is answered", async () => {
    const lists = `/api/v1/chatbots/${BOT}/lists`;
    await dispatch(userListsApi.endpoints.getUserLists.initiate(BOT));
    expect(reads.filter(p => p === lists)).toHaveLength(1);
    await dispatch(
      assistantCopilotAPI.endpoints.answerAssistantCopilotConfirmation.initiate({
        chatbotId: BOT,
        confirmationId: "c-1",
        accept: true,
      }),
    );
    await settle();
    expect(reads.filter(p => p === lists)).toHaveLength(2);
  });
});
