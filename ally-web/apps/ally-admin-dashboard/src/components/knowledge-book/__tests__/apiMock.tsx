import { vi } from "vitest";

/**
 * One controllable stand-in for the book's RTK Query hooks, shared by the component tests. Set
 * `book.*` before rendering; calls land in `book.calls`.
 */
export const book = {
  chapters: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    error: undefined as unknown,
    refetch: vi.fn(),
  },
  sources: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  chunks: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  search: { data: undefined as unknown, isFetching: false, isError: false, refetch: vi.fn() },
  changes: { data: undefined as unknown, isLoading: false, isError: false },
  chatbot: { data: undefined as unknown, isLoading: false, isError: false },
  /** P9: the regroup status read and the lazy estimate. */
  regroup: { data: undefined as unknown, isLoading: false, isError: false },
  estimate: { data: undefined as unknown, isFetching: false, isError: false },
  /** How many times a component read the chapters. */
  chapterReads: 0,
  searchArgs: [] as unknown[],
  calls: [] as Array<{ name: string; arg: unknown }>,
  /** What each mutation answers: a value, or an Error-like to reject with. */
  answers: {} as Record<string, unknown>,
  reset() {
    this.chapters = {
      data: undefined,
      isLoading: false,
      isError: false,
      error: undefined,
      refetch: vi.fn(),
    };
    this.sources = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
    this.chunks = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
    this.search = { data: undefined, isFetching: false, isError: false, refetch: vi.fn() };
    this.changes = { data: undefined, isLoading: false, isError: false };
    this.chatbot = { data: undefined, isLoading: false, isError: false };
    this.regroup = { data: undefined, isLoading: false, isError: false };
    this.estimate = { data: undefined, isFetching: false, isError: false };
    this.chapterReads = 0;
    this.searchArgs = [];
    this.calls = [];
    this.answers = {};
  },
};

const mutation = (name: string) => () =>
  [
    (arg: unknown) => {
      book.calls.push({ name, arg });
      const answer = book.answers[name];
      return {
        unwrap: () =>
          answer && (answer as { __reject?: boolean }).__reject
            ? Promise.reject((answer as { error: unknown }).error)
            : Promise.resolve(answer ?? {}),
      };
    },
    { isLoading: false },
  ] as const;

export const rejects = (error: unknown) => ({ __reject: true, error });

export const apiMock = () => ({
  useGetChatbotQuery: () => book.chatbot,
  useGetBookChaptersQuery: () => {
    book.chapterReads += 1;
    return book.chapters;
  },
  useGetBookSourcesQuery: () => book.sources,
  useGetBookChapterChunksQuery: () => book.chunks,
  useSearchBookQuery: (arg: unknown, options?: { skip?: boolean }) => {
    if (!options?.skip) book.searchArgs.push(arg);
    return options?.skip ? { ...book.search, data: undefined } : book.search;
  },
  useGetBookChangesQuery: (_id: string, options?: { skip?: boolean }) =>
    options?.skip ? { data: undefined, isLoading: false, isError: false } : book.changes,
  useAddBookChunkMutation: mutation("add"),
  useEditBookChunkMutation: mutation("edit"),
  useDeleteBookChunkMutation: mutation("delete"),
  useResyncBookSourceMutation: mutation("resync"),
  useArchiveBookSourceMutation: mutation("archive"),
  useRemoveBookSourceMutation: mutation("remove"),
  useTryBookQuestionMutation: mutation("try"),
  useCreateChatbotDocumentUploadUrlMutation: mutation("uploadUrl"),
  useCreatePrivateChatbotDocumentMutation: mutation("createDocument"),
  // P9: Reorganise.
  useGetBookRegroupQuery: () => book.regroup,
  useLazyGetBookRegroupEstimateQuery: () =>
    [
      (arg: unknown) => {
        book.calls.push({ name: "estimate", arg });
      },
      book.estimate,
    ] as const,
  useStartBookRegroupMutation: mutation("regroupStart"),
  useRetryBookRegroupMutation: mutation("regroupRetry"),
  useApplyBookRegroupMutation: mutation("regroupApply"),
  useDiscardBookRegroupMutation: mutation("regroupDiscard"),
  useUndoBookRegroupMutation: mutation("regroupUndo"),
  // FIX-14DEC 7: the held sources' review, shown in the book.
  useGetKnowledgeReviewQuery: () => ({
    data: {
      documents: [
        {
          id: "held-1",
          title: "directory.pdf",
          findings: [{ kind: "phone", count: 2, sample: "+91 361 245 7800" }],
        },
      ],
    },
    refetch: vi.fn(),
  }),
  useApproveKnowledgeMutation: mutation("approve"),
  useExcludeKnowledgeMutation: mutation("exclude"),
});
