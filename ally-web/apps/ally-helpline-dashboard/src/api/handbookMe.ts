/**
 * A signed-in reader's own Handbook data (plans/book-ai/CONTRACT.md "Reader sync
 * API"): settings, progress, saved chapters, highlights and notes, at
 * `/v1/books/:slug/me/*`.
 *
 * WHY NOT `baseAPI`. The Handbook is a public page that happens to work when you
 * are signed in. `baseAPI` treats a failed refresh as "your session is over" and
 * redirects the whole page to /login — right for the app, wrong for someone reading
 * a chapter. Here a refused login is just a reason to stop syncing quietly (the
 * reader goes on reading, on this device), and a 404 ("the book isn't live") is an
 * ordinary answer. So this slice has its own base query: it attaches the token,
 * tries one refresh on a 401, and never redirects, signs out or clears a token it
 * did not replace. Same reasoning as handbookPublic.ts, helplineGuest.ts and
 * guideVisitor.ts.
 *
 * EVERY CALL IS A MUTATION on purpose: these are imperative calls made by the sync
 * engine, and a reader's private notes must not linger in a query cache after they
 * sign out. Call them with `initiate(arg, { track: false })`.
 *
 * DEV-ONLY FIXTURE. With a fixture active, a development build answers from an
 * in-memory stand-in (pages/book/fixtures/fixtureMeServer.ts); in a production
 * build the branch is dropped.
 */
import {
  type BaseQueryFn,
  createApi,
  type FetchArgs,
  fetchBaseQuery,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";

import { ApiEndpoints, LOCAL_STORAGE_KEYS } from "@constants";

import type {
  CreateNoteBody,
  PatchNoteBody,
  ReaderNoteWire,
  ReaderStateWire,
  SyncStateBody,
} from "../pages/book/types";

const apiRoot = (): string => `${import.meta.env.VITE_API_BASE_URL ?? ""}/api`;

const me = (slug: string, rest = "") =>
  `${apiRoot()}/v1/books/${encodeURIComponent(slug)}/me${rest}`;

const network = fetchBaseQuery({
  baseUrl: "",
  prepareHeaders: headers => {
    const token = window.localStorage.getItem(LOCAL_STORAGE_KEYS.ACCESS_TOKEN);
    if (token) headers.set("authorization", `Bearer ${token}`);
    return headers;
  },
});

/** One refresh at a time: refresh tokens rotate, so two at once would spend the same one twice. */
let refreshing: Promise<boolean> | null = null;

const refreshTokens = (): Promise<boolean> => {
  refreshing ??= (async () => {
    try {
      const refreshToken = window.localStorage.getItem(LOCAL_STORAGE_KEYS.REFRESH_TOKEN);
      if (!refreshToken) return false;
      const res = await fetch(`${apiRoot()}${ApiEndpoints.AUTH.REFRESH}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return false;
      const tokens = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!tokens?.accessToken || !tokens.refreshToken) return false;
      window.localStorage.setItem(LOCAL_STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
      window.localStorage.setItem(LOCAL_STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      // Let the next 401 start a fresh attempt.
      setTimeout(() => {
        refreshing = null;
      }, 0);
    }
  })();
  return refreshing;
};

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extra,
) => {
  if (import.meta.env.DEV) {
    const { fixtureModeFromLocation } = await import("../pages/book/fixtures/fixtureMode");
    const mode = fixtureModeFromLocation();
    if (mode) {
      const { fixtureMeBaseQuery } = await import("../pages/book/fixtures/fixtureMeServer");
      return fixtureMeBaseQuery(args);
    }
  }
  let result = await network(args, api, extra);
  if (result.error?.status === 401 && (await refreshTokens())) {
    result = await network(args, api, extra);
  }
  return result;
};

export const handbookMeAPI = createApi({
  reducerPath: "handbookMeAPI",
  baseQuery,
  endpoints: builder => ({
    getReaderState: builder.mutation<ReaderStateWire, { slug: string }>({
      query: ({ slug }) => ({ url: me(slug, "/state"), method: "GET" }),
    }),
    syncReaderState: builder.mutation<ReaderStateWire, { slug: string; body: SyncStateBody }>({
      query: ({ slug, body }) => ({ url: me(slug, "/state"), method: "PUT", body }),
    }),
    putBookmark: builder.mutation<void, { slug: string; chapterId: string }>({
      query: ({ slug, chapterId }) => ({
        url: me(slug, `/bookmarks/${encodeURIComponent(chapterId)}`),
        method: "PUT",
      }),
    }),
    deleteBookmark: builder.mutation<void, { slug: string; chapterId: string }>({
      query: ({ slug, chapterId }) => ({
        url: me(slug, `/bookmarks/${encodeURIComponent(chapterId)}`),
        method: "DELETE",
      }),
    }),
    listReaderNotes: builder.mutation<{ notes: ReaderNoteWire[] }, { slug: string }>({
      query: ({ slug }) => ({ url: me(slug, "/notes"), method: "GET" }),
    }),
    createReaderNote: builder.mutation<ReaderNoteWire, { slug: string; body: CreateNoteBody }>({
      query: ({ slug, body }) => ({ url: me(slug, "/notes"), method: "POST", body }),
    }),
    patchReaderNote: builder.mutation<
      ReaderNoteWire,
      { slug: string; id: string; body: PatchNoteBody }
    >({
      query: ({ slug, id, body }) => ({
        url: me(slug, `/notes/${encodeURIComponent(id)}`),
        method: "PATCH",
        body,
      }),
    }),
    deleteReaderNote: builder.mutation<void, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: me(slug, `/notes/${encodeURIComponent(id)}`),
        method: "DELETE",
      }),
    }),
  }),
});
