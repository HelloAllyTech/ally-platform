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

import { baseAPI } from "../baseApi";
import { pmAgentAPI } from "../pmAgent";

interface SentRequest {
  url: string;
  method: string;
  body: unknown;
}

describe("pmAgentAPI idea-card invalidation", () => {
  let store: ReturnType<typeof configureStore>;
  let sent: SentRequest[];
  /** What the stubbed server answers, by "METHOD path". Anything else is `{}`. */
  let answers: Record<string, unknown>;

  const respond = async (request: Request) => {
    const text = await request.clone().text();
    const url = new URL(request.url);
    sent.push({
      url: `${url.pathname}${url.search}`,
      method: request.method,
      body: text ? JSON.parse(text) : undefined,
    });
    const key = `${request.method} ${url.pathname.replace("/api", "")}`;
    return new Response(JSON.stringify(key in answers ? answers[key] : {}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  beforeEach(() => {
    sent = [];
    answers = {};
    store = configureStore({
      reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
      middleware: getDefault => getDefault().concat(baseAPI.middleware),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => respond(request)),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dispatch = (action: unknown) => (store.dispatch as (a: unknown) => Promise<any>)(action);

  it("refetches the idea card after a card-changing mutation", async () => {
    const ideaCode = "IDEA-123";

    // Subscribe first, so there is a cache entry to be invalidated/refetched.
    await dispatch(pmAgentAPI.endpoints.getPmAgentIdeaCard.initiate(ideaCode));

    // Now perform a mutation that invalidates the PM Agent card tags.
    await dispatch(pmAgentAPI.endpoints.acceptPmAgentCard.initiate({ id: "card-42" }));

    // Give any (wanted) invalidation refetch the chance to land.
    await new Promise(resolve => setTimeout(resolve, 25));

    const ideaCardUrl = `/api/v1/pm-agent/ideas/${encodeURIComponent(ideaCode)}/card`;
    const ideaCardGets = sent.filter(r => r.method === "GET" && r.url === ideaCardUrl);

    // With correct tagging, the idea-card query should have refetched once after the mutation.
    expect(ideaCardGets.length).toBe(2);
  });
});
