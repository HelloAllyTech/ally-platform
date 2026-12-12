import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The assistant book (plan phase P3): an assistant's knowledge as chapters and chunks.
 * ally-be `chatbot/knowledge/knowledge-book.controller.ts`, `/v1/chatbots/:id/book/*`. Every route
 * answers 404 until the assistant has the `knowledge_book` flag, so the chapters read doubles as
 * "is the book on?" (see `useKnowledgeBookEnabled`).
 */

/** Where a passage came from: cut from a source, typed by hand, or a hand edit of another. */
export type BookChunkOrigin = "system" | "author" | "edited";
/** indexed (answers now), waiting (for credits or the queue), failed. */
export type BookChunkIndexing = "indexed" | "waiting" | "failed";

export interface BookChapter {
  id: string;
  title: string;
  /** One line on what the chapter covers. May be empty. */
  description: string | null;
  language: string | null;
  /** True for a shared chapter: read-only here, edited where it belongs. */
  readOnly: boolean;
  /** For a shared chapter, the assistant it comes from. */
  sharedFrom: string | null;
  chunks: number;
  indexed: number;
  waiting: number;
}

export interface BookChapters {
  chapters: BookChapter[];
  /** Passages read before the book was on, or whose chaptering failed. */
  unfiled: number;
}

export interface BookChunk {
  id: string;
  documentId: string;
  sourceDocumentId: string;
  chapterId: string | null;
  chunkIndex: number;
  text: string;
  origin: BookChunkOrigin;
  indexing: BookChunkIndexing;
  editedBy: number | null;
  updatedAt: string;
}

export interface BookSearchHit extends BookChunk {
  chapterTitle: string | null;
  documentTitle: string;
  matchedBy: Array<"words" | "meaning">;
  similarity: number | null;
}

/** on: words and meaning. paused: no credits. unavailable: the meaning service failed. off: nothing to search. */
export type BookMeaningState = "on" | "paused" | "unavailable" | "off";

export interface BookSearchResult {
  hits: BookSearchHit[];
  meaning: BookMeaningState;
}

export type BookSearchStatus = "indexed" | "waiting";

export interface BookSearchArgs {
  id: string;
  q: string;
  chapterId?: string;
  documentId?: string;
  status?: BookSearchStatus;
}

/** The plain step a source is at while it is read (ally-be `KbIngestStep`). */
export type BookIngestStep = "reading" | "chaptering" | "indexing" | "ready" | "failed";

/** The data behind the after-upload summary (ally-be `ChapteringSummary`, plus when). */
export interface BookSourceSummary {
  language?: string;
  chunks: number;
  boilerplate?: number;
  newChapters: Array<{ id: string; title: string; description?: string; chunks: number }>;
  reusedChapters: Array<{ id: string; title: string; chunks: number }>;
  fallback?: boolean;
  at?: string;
}

export interface BookSource {
  id: string;
  title: string;
  /** pdf, docx, epub, paste, url or manual (typed by hand). */
  sourceType: string;
  sourceUrl: string | null;
  fileName: string | null;
  /** pending, extracting, chunking, indexing, indexed, failed or needs_review. */
  status: string;
  step: BookIngestStep | null;
  /** Why it failed, or "Paused: …" while it waits for credits. */
  statusMessage: string | null;
  lastSyncedAt: string | null;
  chunks: number;
  shared: boolean;
  archived: boolean;
  summary: BookSourceSummary | null;
  actions: { resync: boolean; archive: boolean; remove: boolean };
}

/** One entry per knowledge operation, newest first (ally-be `KbChangeEvent`). */
export interface BookChange {
  id: string;
  userId: number | null;
  kind: string;
  summary: string;
  subject: Record<string, unknown>;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

/** `POST book/chunks` and `PUT book/chunks/:id`. */
export interface BookChunkSaved {
  chunk: BookChunk;
  /** Saved, but not indexed yet: the assistant keeps the old words until credits return. */
  waitingForCredits?: boolean;
  /** An edit that changed nothing. */
  unchanged?: boolean;
}

/** The body of a refused edit (409, `errorCode: "chunk_edit_conflict"`): both texts. */
export interface BookEditConflict {
  errorCode: "chunk_edit_conflict";
  message: string;
  yours: string;
  theirs: { chunkId: string; text: string; editedBy: number | null; at: string } | null;
}

/** P9: where a "Reorganise" stands (ally-be `KbBookRegroupService.view`). */
export type BookRegroupState =
  | "queued"
  | "staging"
  | "waiting_credits"
  | "comparing"
  | "ready"
  | "applying"
  | "applied"
  | "undone"
  | "discarded"
  | "failed";

export interface BookRegroupEstimate {
  sources: number;
  passages: number;
  handPassages: number;
  chaptersNow: number;
  /** The author's share, in US dollars. */
  costUsd: number;
  worstCaseUsd: number;
  /** What Ally pays (template documents). */
  allyPaysUsd: number;
  minutes: number;
  questions: number;
}

export interface BookRegroupAnswer {
  declined: boolean;
  similarity: number | null;
  text: string | null;
  chapterTitle: string | null;
  documentTitle: string | null;
}

export interface BookRegroupReview {
  questions: number;
  fromCheckup: number;
  fromPassages: number;
  differ: number;
  declinesBefore: number;
  declinesAfter: number;
  gate: number;
  chaptersBefore: number;
  chaptersAfter: number;
  examples: Array<{ question: string; before: BookRegroupAnswer; after: BookRegroupAnswer }>;
  at: string;
}

export interface BookRegroup {
  id: string;
  state: BookRegroupState;
  step: "waiting" | "reading" | "credits" | "comparing" | "ready" | "switching" | "failed" | "done";
  /** True while it holds the book's edit lock. */
  locked: boolean;
  progress: { done: number; total: number; current: string | null };
  estimate: BookRegroupEstimate | null;
  review: BookRegroupReview | null;
  skipped: Array<{ documentId: string; title: string; reason: string }>;
  error: string | null;
  startedAt: string | null;
  appliedAt: string | null;
  undoneAt: string | null;
  discardedAt: string | null;
  undoUntil: string | null;
  canUndo: boolean;
  operationId: string | null;
}

/** `GET book/regroup/estimate`: what "Reorganise" shows before it runs. */
export interface BookRegroupPlan {
  live: boolean;
  available: boolean;
  reason: string | null;
  estimate: BookRegroupEstimate;
  skipped: Array<{ documentId: string; title: string; reason: string }>;
  /** Sources still being read: a reorganise waits for them. */
  busy: string[];
  canSpend: boolean;
  current: BookRegroup | null;
}

const base = (id: string) => `/v1/chatbots/${id}/book`;
/** One tag per assistant's book: every read provides it, every change invalidates it. */
/** The retrieval tester (book plan P8, K8): one passage a question would be answered from. */
export interface BookTryHit {
  chunkId: string;
  chapterId: string | null;
  chapterTitle: string | null;
  documentId: string;
  documentTitle: string;
  text: string;
  /** 0 to 1: how close the passage's meaning is to the question. */
  similarity: number;
  tokenCount: number;
  rank: number;
  /** At or above the decline threshold. */
  strongEnough: boolean;
  /** Among the passages the answer would read and cite. */
  cited: boolean;
}

export type BookTryDecision = "answers" | "declines" | "general" | "unknown";

export interface BookTryResult {
  question: string;
  decision: BookTryDecision;
  reason:
    | "above_threshold"
    | "below_threshold"
    | "no_hits"
    | "general_allowed"
    | "meaning_paused"
    | "meaning_unavailable";
  topSimilarity: number | null;
  thresholds: {
    minSimilarity: number;
    declineSimilarity: number;
    similarityBand: number;
    maxPassages: number;
  };
  answerMode: string;
  meaning: BookMeaningState;
  hits: BookTryHit[];
}

const book = (id: string) => ({ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:book` });
/** P9: a switch or its Undo is a History entry, so the History reads again. */
const history = (id: string) => ({ type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id });

export const knowledgeBookApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getBookChapters: builder.query<BookChapters, string>({
      query: id => ({ url: `${base(id)}/chapters`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [book(id)],
    }),
    getBookChapterChunks: builder.query<{ chunks: BookChunk[] }, { id: string; chapterId: string }>(
      {
        query: ({ id, chapterId }) => ({
          url: `${base(id)}/chapters/${chapterId}/chunks`,
          method: HttpMethod.GET,
        }),
        providesTags: (_r, _e, { id }) => [book(id)],
      },
    ),
    addBookChunk: builder.mutation<
      BookChunkSaved,
      { id: string; text: string; chapterId?: string }
    >({
      query: ({ id, text, chapterId }) => ({
        url: `${base(id)}/chunks`,
        method: HttpMethod.POST,
        body: chapterId ? { text, chapterId } : { text },
      }),
      invalidatesTags: (_r, _e, { id }) => [book(id)],
    }),
    editBookChunk: builder.mutation<BookChunkSaved, { id: string; chunkId: string; text: string }>({
      query: ({ id, chunkId, text }) => ({
        url: `${base(id)}/chunks/${chunkId}`,
        method: HttpMethod.PUT,
        body: { text },
      }),
      // Only a saved edit refreshes the book. A refused one (409, someone saved first) must not:
      // the refetch drops the superseded passage from the list, which unmounted the conflict view
      // and lost the author's text before they could see both versions (found in the browser).
      invalidatesTags: (_r, error, { id }) => (error ? [] : [book(id)]),
    }),
    deleteBookChunk: builder.mutation<void, { id: string; chunkId: string }>({
      query: ({ id, chunkId }) => ({
        url: `${base(id)}/chunks/${chunkId}`,
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { id }) => [book(id)],
    }),
    searchBook: builder.query<BookSearchResult, BookSearchArgs>({
      query: ({ id, q, chapterId, documentId, status }) => ({
        url: `${base(id)}/search`,
        method: HttpMethod.GET,
        params: { q, chapterId, documentId, status },
      }),
      providesTags: (_r, _e, { id }) => [book(id)],
    }),
    getBookSources: builder.query<{ sources: BookSource[] }, string>({
      query: id => ({ url: `${base(id)}/sources`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [book(id)],
    }),
    resyncBookSource: builder.mutation<void, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: `${base(id)}/sources/${documentId}/resync`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => [book(id)],
    }),
    archiveBookSource: builder.mutation<void, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: `${base(id)}/sources/${documentId}/archive`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => [book(id)],
    }),
    removeBookSource: builder.mutation<void, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: `${base(id)}/sources/${documentId}`,
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { id }) => [book(id)],
    }),
    /** K8: which passages a question would be answered from, and answer or decline. */
    tryBookQuestion: builder.mutation<BookTryResult, { id: string; question: string }>({
      query: ({ id, question }) => ({
        url: `${base(id)}/try`,
        method: HttpMethod.POST,
        body: { question },
      }),
    }),
    getBookChanges: builder.query<{ changes: BookChange[] }, string>({
      query: id => ({ url: `${base(id)}/changes`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [book(id)],
    }),
    // P9: "Reorganise" (a live regroup), its estimate, the switch, Undo and "Keep the old version".
    getBookRegroup: builder.query<{ regroup: BookRegroup | null }, string>({
      query: id => ({ url: `${base(id)}/regroup`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [book(id)],
    }),
    getBookRegroupEstimate: builder.query<BookRegroupPlan, string>({
      query: id => ({ url: `${base(id)}/regroup/estimate`, method: HttpMethod.GET }),
      keepUnusedDataFor: 0,
    }),
    startBookRegroup: builder.mutation<BookRegroup, string>({
      query: id => ({ url: `${base(id)}/regroup`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => [book(id)],
    }),
    retryBookRegroup: builder.mutation<
      { regroup: BookRegroup | null } | BookRegroup | null,
      string
    >({
      query: id => ({ url: `${base(id)}/regroup/retry`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => [book(id)],
    }),
    applyBookRegroup: builder.mutation<BookRegroup | null, string>({
      query: id => ({ url: `${base(id)}/regroup/apply`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => [book(id), history(id)],
    }),
    discardBookRegroup: builder.mutation<BookRegroup | null, string>({
      query: id => ({ url: `${base(id)}/regroup/discard`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => [book(id)],
    }),
    undoBookRegroup: builder.mutation<BookRegroup | null, string>({
      query: id => ({ url: `${base(id)}/regroup/undo`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => [book(id), history(id)],
    }),
  }),
});

/**
 * Make every knowledge-book read of one assistant fetch again (book plan P8): the workspace calls
 * it when knowledge changed somewhere its own mutations don't see (the copilot, an Undo from the
 * History, an upload finishing, a teammate). RX1 E2: the bot's documents list (the step line's
 * Knowledge step counts it) and the go-live checklist read again too; they kept the old answer.
 */
export const invalidateKnowledgeBook = (id: string) =>
  knowledgeBookApi.util.invalidateTags([
    book(id),
    { type: TAG_TYPES.CHATBOT_DETAIL, id },
    TAG_TYPES.CHECKLIST,
  ]);

export const {
  useGetBookChaptersQuery,
  useGetBookChapterChunksQuery,
  useAddBookChunkMutation,
  useEditBookChunkMutation,
  useDeleteBookChunkMutation,
  useSearchBookQuery,
  useGetBookSourcesQuery,
  useResyncBookSourceMutation,
  useArchiveBookSourceMutation,
  useRemoveBookSourceMutation,
  useGetBookChangesQuery,
  useGetBookRegroupQuery,
  useLazyGetBookRegroupEstimateQuery,
  useStartBookRegroupMutation,
  useRetryBookRegroupMutation,
  useApplyBookRegroupMutation,
  useDiscardBookRegroupMutation,
  useUndoBookRegroupMutation,
  useTryBookQuestionMutation,
} = knowledgeBookApi;
