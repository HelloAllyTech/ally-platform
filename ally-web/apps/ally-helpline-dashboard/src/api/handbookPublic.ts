/**
 * The public Handbook API (plans/book-ai/CONTRACT.md "Public API"), for the reader
 * at /book/:slug. No auth: anyone may read a live book.
 *
 * WHY A SEPARATE createApi. `baseAPI` treats a 401 as an expired session and
 * redirects to /login, and attaches the user's token. Neither belongs here: a
 * reader is usually anonymous, and a 404 from this API is an ordinary answer
 * ("the book isn't live"), not an error to recover from. Same reasoning as
 * helplineGuest.ts and guideVisitor.ts.
 *
 * DEV-ONLY FIXTURES. With `?fixture` in the URL (or VITE_HANDBOOK_FIXTURE=1) a
 * development build answers from a synthetic handbook instead of the network —
 * see pages/book/fixtures. The whole branch sits behind `import.meta.env.DEV`,
 * which Vite replaces with `false` in a production build, so the dynamic import
 * and the fixture module are dropped from the bundle.
 */
import {
  type BaseQueryFn,
  createApi,
  type FetchArgs,
  fetchBaseQuery,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";

import type {
  ChapterResponse,
  FeedbackBody,
  FrontDoor,
  SearchHit,
  Tree,
} from "../pages/book/types";

/** `${VITE_API_BASE_URL}/api`, read when a request is built. */
const apiRoot = (): string => `${import.meta.env.VITE_API_BASE_URL ?? ""}/api`;

const book = (slug: string, rest = "") =>
  `${apiRoot()}/v1/public/books/${encodeURIComponent(slug)}${rest}`;

/** Path segments are encoded one by one so the slashes between them survive. */
const encodePath = (path: string) =>
  path.split("/").filter(Boolean).map(encodeURIComponent).join("/");

const network = fetchBaseQuery({ baseUrl: "" });

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extra,
) => {
  if (import.meta.env.DEV) {
    const { fixtureModeFromLocation } = await import("../pages/book/fixtures/fixtureMode");
    const mode = fixtureModeFromLocation();
    if (mode) {
      const { fixtureBaseQuery } = await import("../pages/book/fixtures/fixtureServer");
      return fixtureBaseQuery(args, mode);
    }
  }
  return network(args, api, extra);
};

export const handbookPublicAPI = createApi({
  reducerPath: "handbookPublicAPI",
  baseQuery,
  // A reader moves between a handful of chapters; keep them for a few minutes so
  // going back is instant.
  keepUnusedDataFor: 300,
  endpoints: builder => ({
    getBookFrontDoor: builder.query<FrontDoor, string>({
      query: slug => ({ url: book(slug) }),
    }),
    getBookTree: builder.query<Tree, string>({
      // The browser's HTTP cache does the ETag dance (If-None-Match → 304).
      query: slug => ({ url: book(slug, "/tree") }),
    }),
    getBookChapter: builder.query<ChapterResponse, { slug: string; path: string }>({
      query: ({ slug, path }) => ({ url: book(slug, `/chapters/${encodePath(path)}`) }),
    }),
    searchBook: builder.query<
      { results: SearchHit[] },
      { slug: string; q: string; limit?: number }
    >({
      query: ({ slug, q, limit = 20 }) => ({ url: book(slug, "/search"), params: { q, limit } }),
      keepUnusedDataFor: 60,
    }),
    sendBookFeedback: builder.mutation<void, { slug: string; body: FeedbackBody }>({
      query: ({ slug, body }) => ({ url: book(slug, "/feedback"), method: "POST", body }),
    }),
  }),
});

export const {
  useGetBookFrontDoorQuery,
  useLazyGetBookFrontDoorQuery,
  useGetBookTreeQuery,
  useGetBookChapterQuery,
  useSearchBookQuery,
  useSendBookFeedbackMutation,
  usePrefetch: useHandbookPrefetch,
} = handbookPublicAPI;
