import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks as the sibling api tests (see knowledgeBook.test.ts).
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import baseApiSource from "../baseApi.ts?raw";
import { baseAPI } from "../baseApi";
import { handbookApi } from "../handbook";
import handbookSource from "../handbook.ts?raw";

interface SentRequest {
  url: string;
  method: string;
  body: unknown;
}

/**
 * The Handbook's RTK Query slice: each call goes to the route the P1 controller serves, a change
 * refreshes the documents and the Overview together, and no request can carry a filename.
 */
describe("handbookApi", () => {
  let store: ReturnType<typeof configureStore>;
  let sent: SentRequest[];
  let answers: Record<string, [number, unknown]>;

  beforeEach(() => {
    sent = [];
    answers = {};
    store = configureStore({
      reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
      middleware: getDefault => getDefault().concat(baseAPI.middleware),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        const text = await request.clone().text();
        const url = new URL(request.url);
        sent.push({
          url: `${url.pathname}${url.search}`,
          method: request.method,
          body: text ? JSON.parse(text) : undefined,
        });
        const [status, body] = answers[`${request.method} ${url.pathname.replace("/api", "")}`] ?? [
          200,
          {},
        ];
        return new Response(status === 204 ? null : JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const dispatch = (action: unknown) => (store.dispatch as (a: unknown) => Promise<any>)(action);
  const base = "/api/v1/handbooks/ai";

  it("registers every tag it uses in baseApi", () => {
    const used = [...new Set(handbookSource.match(/TAG_TYPES\.[A-Z0-9_]+/g) ?? [])];
    expect(used.length).toBeGreaterThan(0);
    for (const tag of used) expect(baseApiSource.includes(tag)).toBe(true);
  });

  it("reads the overview and the documents", async () => {
    answers["GET /v1/handbooks/ai/overview"] = [200, { documents: 2 }];
    answers["GET /v1/handbooks/ai/sources"] = [200, { sources: [] }];
    expect((await dispatch(handbookApi.endpoints.getHandbookOverview.initiate("ai"))).data).toEqual(
      {
        documents: 2,
      },
    );
    expect((await dispatch(handbookApi.endpoints.getHandbookSources.initiate("ai"))).data).toEqual({
      sources: [],
    });
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual([
      `GET ${base}/overview`,
      `GET ${base}/sources`,
    ]);
  });

  it("presigns with a type and a size, and nothing else", async () => {
    answers["POST /v1/handbooks/ai/sources/presign"] = [201, { sourceId: "s1" }];
    // An extra field handed to the mutation (as a bug might) must not reach the wire.
    await dispatch(
      handbookApi.endpoints.presignHandbookSource.initiate({
        slug: "ai",
        fileType: "pdf",
        sizeBytes: 123,
        fileName: "should-never-be-sent.pdf",
      } as never),
    );
    expect(sent[0]).toEqual({
      method: "POST",
      url: `${base}/sources/presign`,
      body: { fileType: "pdf", sizeBytes: 123 },
    });
  });

  it("confirms, retries, aliases and removes at the controller's routes", async () => {
    await dispatch(handbookApi.endpoints.confirmHandbookSource.initiate({ slug: "ai", id: "s1" }));
    await dispatch(handbookApi.endpoints.retryHandbookSource.initiate({ slug: "ai", id: "s1" }));
    await dispatch(
      handbookApi.endpoints.setHandbookAlias.initiate({ slug: "ai", id: "s1", alias: "Q3" }),
    );
    await dispatch(
      handbookApi.endpoints.setHandbookAlias.initiate({ slug: "ai", id: "s1", alias: null }),
    );
    await dispatch(handbookApi.endpoints.removeHandbookSource.initiate({ slug: "ai", id: "s1" }));
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual([
      `POST ${base}/sources/s1/confirm`,
      `POST ${base}/sources/s1/retry`,
      `PATCH ${base}/sources/s1`,
      `PATCH ${base}/sources/s1`,
      `DELETE ${base}/sources/s1`,
    ]);
    expect(sent[2].body).toEqual({ alias: "Q3" });
    // Clearing sends an empty string: that is how the controller reads "no alias".
    expect(sent[3].body).toEqual({ alias: "" });
  });

  it("refreshes the documents and the Overview after a change, but not after a refused presign", async () => {
    answers["GET /v1/handbooks/ai/overview"] = [200, { documents: 1 }];
    answers["GET /v1/handbooks/ai/sources"] = [200, { sources: [] }];
    const overview = dispatch(handbookApi.endpoints.getHandbookOverview.initiate("ai"));
    const sources = dispatch(handbookApi.endpoints.getHandbookSources.initiate("ai"));
    await Promise.all([overview, sources]);
    const reads = () => sent.filter(s => s.method === "GET").length;
    expect(reads()).toBe(2);

    await dispatch(handbookApi.endpoints.removeHandbookSource.initiate({ slug: "ai", id: "s1" }));
    await vi.waitFor(() => expect(reads()).toBe(4));

    answers["POST /v1/handbooks/ai/sources/presign"] = [400, { message: "no" }];
    await dispatch(
      handbookApi.endpoints.presignHandbookSource.initiate({
        slug: "ai",
        fileType: "pdf",
        sizeBytes: 1,
      }),
    );
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(reads()).toBe(4);
  });

  it("hands a failure to the caller untouched", async () => {
    answers["GET /v1/handbooks/ai/overview"] = [500, { message: "down" }];
    const result = await dispatch(handbookApi.endpoints.getHandbookOverview.initiate("ai"));
    expect(result.error).toMatchObject({ status: 500 });
  });
});
