import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Handbook's staff screen (plans/book-ai §10: Overview, Documents, Handbook, Versions,
 * Settings). ally-be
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

/** The Overview's state (plans/book-ai CONTRACT `Overview.state`). */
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
  /**
   * Part 2 (the update engine) adds the fields below. They are optional only so a server from the
   * first release still renders; every engine-era answer carries all of them.
   */
  state?: HandbookState;
  version?: { id: string; number: number; publishedAt: string } | null;
  /** The latest update that is still going, or that finished in the last 24 hours. */
  run?: HandbookRun | null;
  keyPointsTotal?: number;
  /** Chapters in the published version. */
  chapters?: number;
  /** Reader flags not yet looked at. */
  flagsNew?: number;
  /** Enough new documents are waiting that an update is worth it (Settings → nudge). */
  nudge?: boolean;
  /** What the quality check held, while an update is held. */
  issues?: HandbookIssue[];
}

/** A quality-check problem (ally-be `HandbookGateCode`). `title` is the chapter's, when there is one. */
export interface HandbookIssue {
  code: string;
  nodeId?: string;
  title?: string;
}

export type HandbookRunStatus =
  | "previewed"
  | "running"
  | "paused_cap"
  | "held"
  | "failed"
  | "done"
  | "cancelled";

export type HandbookRunPhase = "sorting" | "outlining" | "writing" | "checking" | "publishing";

/** One update, as the server tracks it (CONTRACT `Run`). Money is in US dollars. */
export interface HandbookRun {
  id: string;
  kind: "first" | "update";
  status: HandbookRunStatus;
  phase: HandbookRunPhase | null;
  /** Chapters written of chapters to write. */
  progress: { done: number; total: number } | null;
  spentUsd: number;
  capUsd: number | null;
  /** Chapters already written by this update: kept after any stop. */
  keptChapters: number;
  /** A fixed code (`cap_reached`, `gate_failed`, `processing_failed`, …), never free text. */
  errorCode: string | null;
  issues: HandbookIssue[];
  resultVersionId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** What an update would do, before any money is spent (`POST updates/preview`). */
export interface HandbookPreview {
  runId: string;
  firstGeneration: boolean;
  changed: { nodeId: string; title: string; reason: string }[];
  /** A first generation: the planned sections (reason = "N chapters…"). An update: new groups. */
  added: { title: string; reason: string }[];
  merged: { title: string; into: string }[];
  removed: { title: string }[];
  estimate: { lowUsd: number; highUsd: number; chapters: number };
  suggestedCapUsd: number;
}

export interface HandbookVersionRow {
  id: string;
  number: number;
  /** `draft` is a version an update made that the quality check held: never shown to readers. */
  status: "draft" | "published" | "superseded";
  publishedAt: string | null;
  summary: { added: number; updated: number; merged: number; removed: number };
  costUsd: number | null;
  restoredFrom: number | null;
}

export type HandbookChangeGrade = "new" | "small" | "meaningful" | "major";

export interface HandbookVersionReview extends HandbookVersionRow {
  changes: {
    kind: "added" | "updated" | "merged" | "removed";
    nodeId: string;
    title: string;
    grade: HandbookChangeGrade | null;
    whatChanged: string | null;
  }[];
}

/** One row of the outline: the working tree, each chapter at its newest written text. */
export interface HandbookNode {
  id: string;
  parentId: string | null;
  type: "section" | "subsection" | "chapter";
  title: string;
  slug: string;
  level: string | null;
  readingMinutes: number | null;
  hidden: boolean;
  revision: number | null;
  lastChange: { grade: string; whatChanged: string | null; at: string } | null;
}

export interface HandbookChapter extends HandbookNode {
  bodyMd: string;
  inShort: string;
  takeaways: string[];
  history: { revision: number; grade: string; whatChanged: string | null; at: string }[];
  /** Only on the answer to a change-size override: what that did, in the server's words. */
  gradeNote?: string;
}

export type HandbookFlagStatus = "new" | "seen" | "resolved";

/** A note a reader left on a chapter. `text` is the reader's own words: shown, never logged. */
export interface HandbookFlag {
  id: string;
  nodeId: string;
  chapterTitle: string;
  revision: number;
  kind: string;
  text: string | null;
  status: HandbookFlagStatus;
  at: string;
}

export type HandbookVoice = "beginner_friendly" | "balanced" | "intermediate";

export interface HandbookSettings {
  voice: HandbookVoice | string;
  tagline: string;
  aboutText: string;
  newWindowDays: number;
  nudgeAfterDocuments: number;
  defaultCapUsd: number;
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

/**
 * What an update touches when it starts, stops or finishes: the Overview, the documents' "In
 * version", the versions list and the outline. One list so no screen is left stale.
 */
const afterRunTags = (slug: string) => [
  ...handbookTags(slug),
  { type: TAG_TYPES.HANDBOOK_VERSIONS, id: slug },
  { type: TAG_TYPES.HANDBOOK_OUTLINE, id: slug },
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

    // ── Part 2: updating the handbook ────────────────────────────────────────────────────────
    /** Free: works out what an update would change and what it may cost. Nothing is cached. */
    previewHandbookUpdate: builder.mutation<HandbookPreview, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.PREVIEW(slug), method: HttpMethod.POST }),
    }),
    /** Spends money: starts a previewed update under a spending limit. A double click is safe. */
    startHandbookUpdate: builder.mutation<
      HandbookRun,
      { slug: string; runId: string; capUsd: number }
    >({
      query: ({ slug, runId, capUsd }) => ({
        url: ApiEndpoints.HANDBOOK.RUN_UPDATE(slug),
        method: HttpMethod.POST,
        body: { runId, capUsd },
      }),
      invalidatesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug }],
    }),
    /** Polled every 2 s while the update is running, and only then. */
    getHandbookRun: builder.query<HandbookRun, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.RUN(slug, id),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id }) => [{ type: TAG_TYPES.HANDBOOK_RUN, id }],
    }),
    resumeHandbookUpdate: builder.mutation<
      HandbookRun,
      { slug: string; id: string; capUsd?: number }
    >({
      query: ({ slug, id, capUsd }) => ({
        url: ApiEndpoints.HANDBOOK.RESUME(slug, id),
        method: HttpMethod.POST,
        body: capUsd === undefined ? {} : { capUsd },
      }),
      invalidatesTags: (_r, _e, { slug, id }) => [
        { type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug },
        { type: TAG_TYPES.HANDBOOK_RUN, id },
      ],
    }),
    cancelHandbookUpdate: builder.mutation<HandbookRun, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.CANCEL(slug, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { slug, id }) => [
        ...afterRunTags(slug),
        { type: TAG_TYPES.HANDBOOK_RUN, id },
      ],
    }),
    // ── Versions ─────────────────────────────────────────────────────────────────────────────
    getHandbookVersions: builder.query<{ versions: HandbookVersionRow[] }, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.VERSIONS(slug), method: HttpMethod.GET }),
      providesTags: (_r, _e, slug) => [{ type: TAG_TYPES.HANDBOOK_VERSIONS, id: slug }],
    }),
    getHandbookVersion: builder.query<HandbookVersionReview, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.VERSION(slug, id),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_VERSIONS, id: slug }],
    }),
    /** Readers see an older version again, as a NEW version. The dialog says so first. */
    restoreHandbookVersion: builder.mutation<{ versionId: string }, { slug: string; id: string }>({
      query: ({ slug, id }) => ({
        url: ApiEndpoints.HANDBOOK.RESTORE(slug, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, error, { slug }) => (error ? [] : afterRunTags(slug)),
    }),
    setHandbookVisibility: builder.mutation<
      { visibility: "hidden" | "live" },
      { slug: string; visibility: "hidden" | "live" }
    >({
      query: ({ slug, visibility }) => ({
        url: ApiEndpoints.HANDBOOK.VISIBILITY(slug),
        method: HttpMethod.POST,
        body: { visibility },
      }),
      invalidatesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug }],
    }),

    // ── The handbook itself ──────────────────────────────────────────────────────────────────
    getHandbookOutline: builder.query<{ nodes: HandbookNode[] }, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.OUTLINE(slug), method: HttpMethod.GET }),
      providesTags: (_r, _e, slug) => [{ type: TAG_TYPES.HANDBOOK_OUTLINE, id: slug }],
    }),
    getHandbookChapter: builder.query<HandbookChapter, { slug: string; nodeId: string }>({
      query: ({ slug, nodeId }) => ({
        url: ApiEndpoints.HANDBOOK.CHAPTER(slug, nodeId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_OUTLINE, id: slug }],
    }),
    /** Instant and reversible: readers see "temporarily unavailable" until it is shown again. */
    setHandbookChapterHidden: builder.mutation<
      { hidden: boolean },
      { slug: string; nodeId: string; hidden: boolean }
    >({
      query: ({ slug, nodeId, hidden }) => ({
        url: ApiEndpoints.HANDBOOK.NODE_HIDDEN(slug, nodeId, hidden),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { slug }) => [
        { type: TAG_TYPES.HANDBOOK_OUTLINE, id: slug },
        { type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug },
      ],
    }),
    /** "How big was this change?": changes the stored size of one revision, never a new one. */
    setHandbookChangeGrade: builder.mutation<
      HandbookChapter,
      { slug: string; nodeId: string; revision: number; grade: "small" | "meaningful" | "major" }
    >({
      query: ({ slug, nodeId, revision, grade }) => ({
        url: ApiEndpoints.HANDBOOK.GRADE(slug, nodeId),
        method: HttpMethod.POST,
        body: { revision, grade },
      }),
      invalidatesTags: (_r, error, { slug }) =>
        error ? [] : [{ type: TAG_TYPES.HANDBOOK_OUTLINE, id: slug }],
    }),

    // ── Reader flags ─────────────────────────────────────────────────────────────────────────
    getHandbookFlags: builder.query<
      { flags: HandbookFlag[] },
      { slug: string; status: HandbookFlagStatus }
    >({
      query: ({ slug, status }) => ({
        url: ApiEndpoints.HANDBOOK.FLAGS(slug),
        method: HttpMethod.GET,
        params: { status },
      }),
      providesTags: (_r, _e, { slug }) => [{ type: TAG_TYPES.HANDBOOK_FLAGS, id: slug }],
    }),
    setHandbookFlagStatus: builder.mutation<
      HandbookFlag,
      { slug: string; id: string; status: "seen" | "resolved" }
    >({
      query: ({ slug, id, status }) => ({
        url: ApiEndpoints.HANDBOOK.FLAG(slug, id),
        method: HttpMethod.PATCH,
        body: { status },
      }),
      invalidatesTags: (_r, _e, { slug }) => [
        { type: TAG_TYPES.HANDBOOK_FLAGS, id: slug },
        { type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug },
      ],
    }),

    // ── Settings ─────────────────────────────────────────────────────────────────────────────
    getHandbookSettings: builder.query<HandbookSettings, string>({
      query: slug => ({ url: ApiEndpoints.HANDBOOK.SETTINGS(slug), method: HttpMethod.GET }),
      providesTags: (_r, _e, slug) => [{ type: TAG_TYPES.HANDBOOK_SETTINGS, id: slug }],
    }),
    updateHandbookSettings: builder.mutation<
      HandbookSettings,
      { slug: string; patch: Partial<HandbookSettings> }
    >({
      query: ({ slug, patch }) => ({
        url: ApiEndpoints.HANDBOOK.SETTINGS(slug),
        method: HttpMethod.PATCH,
        body: patch,
      }),
      invalidatesTags: (_r, error, { slug }) =>
        error
          ? []
          : [
              { type: TAG_TYPES.HANDBOOK_SETTINGS, id: slug },
              { type: TAG_TYPES.HANDBOOK_OVERVIEW, id: slug },
            ],
    }),
  }),
});

/** After an update stops, finishes or is held, every screen it could have changed asks again. */
export const handbookRunSettledTags = afterRunTags;

export const {
  useGetHandbookOverviewQuery,
  useGetHandbookSourcesQuery,
  usePresignHandbookSourceMutation,
  useConfirmHandbookSourceMutation,
  useSetHandbookAliasMutation,
  useRetryHandbookSourceMutation,
  useRemoveHandbookSourceMutation,
  usePreviewHandbookUpdateMutation,
  useStartHandbookUpdateMutation,
  useGetHandbookRunQuery,
  useResumeHandbookUpdateMutation,
  useCancelHandbookUpdateMutation,
  useGetHandbookVersionsQuery,
  useGetHandbookVersionQuery,
  useRestoreHandbookVersionMutation,
  useSetHandbookVisibilityMutation,
  useGetHandbookOutlineQuery,
  useGetHandbookChapterQuery,
  useSetHandbookChapterHiddenMutation,
  useSetHandbookChangeGradeMutation,
  useGetHandbookFlagsQuery,
  useSetHandbookFlagStatusMutation,
  useGetHandbookSettingsQuery,
  useUpdateHandbookSettingsMutation,
} = handbookApi;
