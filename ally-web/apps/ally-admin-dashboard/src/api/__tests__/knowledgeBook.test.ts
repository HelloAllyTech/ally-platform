import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks as the sibling api tests (see allyGuide.test.ts).
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import baseApiSource from "../baseApi.ts?raw";
import { baseAPI } from "../baseApi";
import { knowledgeBookApi } from "../knowledgeBook";
import bookSource from "../knowledgeBook.ts?raw";

interface SentRequest {
  url: string;
  method: string;
  body: unknown;
}

const BOT = "7f1c2a9e-0000-4000-8000-000000000001";
const CHAPTER = "7f1c2a9e-0000-4000-8000-000000000002";
const CHUNK = "7f1c2a9e-0000-4000-8000-000000000003";
const DOC = "7f1c2a9e-0000-4000-8000-000000000004";

/**
 * The assistant book's RTK Query slice: each call goes to the P2 route the controller serves, with
 * what the controller reads, and a change refreshes the book. A 404 and a 409 are read by the
 * screens (book off; two editors), so their bodies must reach the caller untouched.
 */
describe("knowledgeBookApi", () => {
  let store: ReturnType<typeof configureStore>;
  let sent: SentRequest[];
  /** "METHOD path" to [status, body]. Anything else answers 200 `{}`. */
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
  const book = `/api/v1/chatbots/${BOT}/book`;

  it("registers every tag it uses in baseApi", () => {
    const used = [...new Set(bookSource.match(/TAG_TYPES\.[A-Z0-9_]+/g) ?? [])];
    expect(used.length).toBeGreaterThan(0);
    for (const tag of used) expect(baseApiSource.includes(tag)).toBe(true);
  });

  it("reads the chapters", async () => {
    answers[`GET /v1/chatbots/${BOT}/book/chapters`] = [200, { chapters: [], unfiled: 2 }];
    const result = await dispatch(knowledgeBookApi.endpoints.getBookChapters.initiate(BOT));
    expect(result.data).toEqual({ chapters: [], unfiled: 2 });
    expect(sent[0]).toMatchObject({ method: "GET", url: `${book}/chapters` });
  });

  it("hands a 404 to the caller: that is how a screen learns the book is off", async () => {
    answers[`GET /v1/chatbots/${BOT}/book/chapters`] = [404, { message: "not switched on" }];
    const result = await dispatch(knowledgeBookApi.endpoints.getBookChapters.initiate(BOT));
    expect(result.error).toMatchObject({ status: 404 });
    expect(result.data).toBeUndefined();
  });

  it("reads one chapter's passages", async () => {
    await dispatch(
      knowledgeBookApi.endpoints.getBookChapterChunks.initiate({ id: BOT, chapterId: CHAPTER }),
    );
    expect(sent[0]).toMatchObject({ method: "GET", url: `${book}/chapters/${CHAPTER}/chunks` });
  });

  it("adds a passage, with the chapter only when one is given", async () => {
    await dispatch(knowledgeBookApi.endpoints.addBookChunk.initiate({ id: BOT, text: "Hello" }));
    await dispatch(
      knowledgeBookApi.endpoints.addBookChunk.initiate({
        id: BOT,
        text: "Hi",
        chapterId: CHAPTER,
      }),
    );
    expect(sent[0]).toMatchObject({
      method: "POST",
      url: `${book}/chunks`,
      body: { text: "Hello" },
    });
    expect(sent[1].body).toEqual({ text: "Hi", chapterId: CHAPTER });
  });

  it("edits a passage by id with its new text", async () => {
    await dispatch(
      knowledgeBookApi.endpoints.editBookChunk.initiate({ id: BOT, chunkId: CHUNK, text: "New" }),
    );
    expect(sent[0]).toMatchObject({
      method: "PUT",
      url: `${book}/chunks/${CHUNK}`,
      body: { text: "New" },
    });
  });

  it("hands both texts of a refused edit (409) to the caller", async () => {
    const conflict = {
      errorCode: "chunk_edit_conflict",
      message: "Someone else changed this passage",
      yours: "mine",
      theirs: { chunkId: "c2", text: "theirs", editedBy: 4, at: "2026-11-29T10:00:00Z" },
    };
    answers[`PUT /v1/chatbots/${BOT}/book/chunks/${CHUNK}`] = [409, conflict];
    const result = await dispatch(
      knowledgeBookApi.endpoints.editBookChunk.initiate({ id: BOT, chunkId: CHUNK, text: "mine" }),
    );
    expect(result.error).toMatchObject({ status: 409, data: conflict });
  });

  it("deletes a passage", async () => {
    answers[`DELETE /v1/chatbots/${BOT}/book/chunks/${CHUNK}`] = [204, null];
    await dispatch(
      knowledgeBookApi.endpoints.deleteBookChunk.initiate({ id: BOT, chunkId: CHUNK }),
    );
    expect(sent[0]).toMatchObject({ method: "DELETE", url: `${book}/chunks/${CHUNK}` });
  });

  it("searches with only the filters that are set", async () => {
    await dispatch(knowledgeBookApi.endpoints.searchBook.initiate({ id: BOT, q: "shifts" }));
    await dispatch(
      knowledgeBookApi.endpoints.searchBook.initiate({
        id: BOT,
        q: "shifts",
        chapterId: CHAPTER,
        status: "waiting",
      }),
    );
    expect(sent[0].url).toBe(`${book}/search?q=shifts`);
    expect(sent[1].url).toBe(`${book}/search?q=shifts&chapterId=${CHAPTER}&status=waiting`);
  });

  it("re-syncs, archives and removes a source on the routes the controller serves", async () => {
    for (const path of ["resync", "archive"]) {
      answers[`POST /v1/chatbots/${BOT}/book/sources/${DOC}/${path}`] = [204, null];
    }
    answers[`DELETE /v1/chatbots/${BOT}/book/sources/${DOC}`] = [204, null];
    await dispatch(
      knowledgeBookApi.endpoints.resyncBookSource.initiate({ id: BOT, documentId: DOC }),
    );
    await dispatch(
      knowledgeBookApi.endpoints.archiveBookSource.initiate({ id: BOT, documentId: DOC }),
    );
    await dispatch(
      knowledgeBookApi.endpoints.removeBookSource.initiate({ id: BOT, documentId: DOC }),
    );
    expect(sent.map(r => `${r.method} ${r.url}`)).toEqual([
      `POST ${book}/sources/${DOC}/resync`,
      `POST ${book}/sources/${DOC}/archive`,
      `DELETE ${book}/sources/${DOC}`,
    ]);
  });

  it("re-reads the chapters after a change, so counts and the tree stay true", async () => {
    answers[`GET /v1/chatbots/${BOT}/book/chapters`] = [200, { chapters: [], unfiled: 0 }];
    const subscription = dispatch(knowledgeBookApi.endpoints.getBookChapters.initiate(BOT));
    await subscription;
    sent.length = 0;
    await dispatch(knowledgeBookApi.endpoints.addBookChunk.initiate({ id: BOT, text: "Hello" }));
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(sent.map(r => r.method)).toEqual(["POST", "GET"]);
    expect(sent[1].url).toBe(`${book}/chapters`);
    (await subscription).unsubscribe?.();
  });

  it("reads the sources and the change log", async () => {
    await dispatch(knowledgeBookApi.endpoints.getBookSources.initiate(BOT));
    await dispatch(knowledgeBookApi.endpoints.getBookChanges.initiate(BOT));
    expect(sent.map(r => r.url)).toEqual([`${book}/sources`, `${book}/changes`]);
  });
});
