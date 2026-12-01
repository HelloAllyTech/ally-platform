import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Handbook's staff screen (plans/book-ai, part 1: Overview and Documents). ally-be
 * `src/handbook`, `/v1/handbooks/:slug/*`, every route behind the `handbook` toggle.
 *
 * Confidentiality (the owner's rule): nothing here carries a filename. A document is a numbered
 * label the server hands out (`Document 014`) plus facts that identify nothing. `presign` is sent a
 * file type and a size, and nothing else; the browser keeps the real name for the page session.
 */

/** Where a document is in the pipeline (ally-be `HandbookSourceStatus`). */
export type HandbookSourceStatus =
  | "uploading"
  | "queued"
  | "reading"
  | "ready"
  | "failed"
  | "duplicate"
  | "removed";

export type HandbookFileType = "pdf" | "epub";

/** The fixed failure vocabulary (ally-be `HandbookErrorCode`). Never a parser's own words. */
export type HandbookErrorCode =
  | "scanned_pdf"
  | "protected_file"
  | "unreadable"
  | "too_long"
  | "no_key_points"
  | "upload_incomplete"
  | "processing_failed";

export interface HandbookSource {
  id: string;
  /** `Document 014`: the only name a document has. */
  label: string;
  /** The staff member's own private code for it, if they gave one. Admin-only. */
  alias: string | null;
  fileType: string;
  pages: number | null;
  sizeBytes: number;
  status: HandbookSourceStatus;
  errorCode: string | null;
  duplicateOfLabel: string | null;
  noteCount: number;
  /** Null until the document's key points are part of a published version. */
  includedInVersion: string | null;
  /** The file is still waiting on the server, so Retry is possible. */
  canRetry: boolean;
  createdAt: string;
}

/** The first release's one next step. `state` (below) supersedes it once the server sends it. */
export type HandbookNextStep = "add_documents" | "reading" | "ready";

/** The Overview's state (plans/book-ai CONTRACT). Part 1 can reach the first five. */
export type HandbookState =
  | "empty"
  | "reading"
  | "ready_first"
  | "pending"
  | "up_to_date"
  | "running"
  | "paused_cap"
  | "failed"
  | "held";

export interface HandbookOverview {
  slug: string;
  title: string;
  /** `hidden` until the owner makes the book live. */
  visibility: "hidden" | "live" | string;
  documents: number;
  reading: number;
  ready: number;
  failed: number;
  /** Ready documents not yet in a published version. */
  pending: number;
  keyPoints: number;
  nextStep: HandbookNextStep;
  /** Sent once the update engine exists (later parts); absent from the first release. */
  state?: HandbookState;
  version?: { id: string; number: number; publishedAt: string } | null;
}

/** What `POST sources/presign` answers: where to PUT, and the header it must carry. */
export interface HandbookPresign {
  sourceId: string;
  label: string;
  uploadUrl: string;
  /** The `Content-Type` header the PUT must carry: it is part of the signature. */
  contentType: string;
  expiresInSeconds: number;
  maxBytes: number;
}

/** Documents and the Overview's counts move together, so a change to one refreshes both. */
export const handbookTags = (slug: string) => [
  { type: TAG_TYPES.HANDBOOK_SOURCES, id: slug },
  { type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug },
];

export const handbookApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHandbookOverview: builder.query<HandbookOverview, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.OVERVIEW(slug), method: HttpMethod.GET }),
      providesTags: (_r, _e, slug) => [{ type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug }],
    }),
    getHandbookSources: builder.query<{ sources: HandbookSource[] }, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.SOURCES(slug), method: HttpMethod.GET }),
      providesTags: (_r, _e, slug) => [{ type: TAG_TYPES.HANDBOOK_SOURCES, id: slug }],
    }),
    /**
     * Step 1 of an upload. The body is a type and a size: no field here can hold a filename, which
     * is what the confidentiality test pins. It reserves the label, so the list refreshes at once
     * and the new row shows while the file goes up.
     */
    presignHandbookSource: builder.mutation<
      HandbookPresign,
      { slug: string; fileType: HandbookFileType; sizeBytes: number }
    >({
      query: ({ slug, fileType, sizeBytes }) => ({
        url: ApiEndpoints.HANDBOOK.PRESIGN(slug),
        method: HttpMethod.POST,
        body: { fileType, sizeBytes },
      }),
      invalidatesTags: (_r, error, { slug }) => (error ? [] : handbookTags(slug)),
    }),
    /** Step 3: the PUT finished; the server checks the object and queues it for reading. */
    confirmHandbookSource: builder.mutation<HandbookSource, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.CONFIRM(slug, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { slug }) => handbookTags(slug),
    }),
    setHandbookAlias: builder.mutation<
      HandbookSource,
      { slug: string; id: string; alias: string | null }
    >({
      query: ({ slug, id, alias }) => ({
        url: ApiEndpoints.HANDBOOK.SOURCE(slug, id),
        method: HttpMethod.PATCH,
        // An empty string clears the alias: that is how the controller reads it.
        body: { alias: alias ?? "" },
      }),
      invalidatesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_SOURCES, id: slug }],
    }),
    retryHandbookSource: builder.mutation<HandbookSource, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.RETRY(slug, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { slug }) => handbookTags(slug),
    }),
    /** Irreversible: the key points go and no file is kept. The dialog says so first. */
    removeHandbookSource: builder.mutation<
      { removedKeyPoints: number },
      { slug: string; id: string }
    >({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.SOURCE(slug, id),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { slug }) => handbookTags(slug),
    }),
  }),
});

export const {
  useGetHandbookOverviewQuery,
  useGetHandbookSourcesQuery,
  usePresignHandbookSourceMutation,
  useConfirmHandbookSourceMutation,
  useSetHandbookAliasMutation,
  useRetryHandbookSourceMutation,
  useRemoveHandbookSourceMutation,
} = handbookApi;
