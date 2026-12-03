import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type {
  RoadmapBuildMode,
  RoadmapIdeaStage,
  RoadmapItemDetail,
  RoadmapItemRow,
} from "../types/roadmapV2";
import type {
  RoadmapAddToResult,
  RoadmapAnswerRequest,
  RoadmapBatchReviewItem,
  RoadmapBatchReviewResult,
  RoadmapCommentRequest,
  RoadmapConversationPost,
  RoadmapDictationResult,
  RoadmapDraftCreate,
  RoadmapDraftDetail,
  RoadmapDraftPatch,
  RoadmapDraftPatchResult,
  RoadmapDraftRow,
  RoadmapLeadRequest,
  RoadmapLeadSuggestions,
  RoadmapQuestionAnswers,
  RoadmapReviewRequest,
  RoadmapReviewResult,
  RoadmapSessionAnswers,
  RoadmapSimilarIdea,
  RoadmapSubmitChoice,
  RoadmapSubmitResult,
} from "../types/roadmapV2Flow";

/**
 * Roadmap v2's idea flow (P3 contract): New idea, drafts, dictation, the Owner's review and lead,
 * and the answers and comments on a shared plan session.
 *
 * Tags reuse Roadmap v2's one tag type with their own ids, so nothing here needs a new entry in
 * the shared tag list: `DRAFTS` (My drafts), `DRAFT:<code>`, `ANSWERS:<sessionId>`. Review and lead
 * calls invalidate the idea and the lists, exactly as an item-changed socket event would.
 *
 * Drafts never refetch on their own autosave: the page holds the text locally, and a refetch in
 * the middle of typing would move the caret. PATCH writes its version and savedAt into the cached
 * draft instead.
 */
const T = TAG_TYPES.ROADMAP_V2_ITEMS;
const draftsTag = { type: T, id: "DRAFTS" } as const;
const draftTag = (code: string) => ({ type: T, id: `DRAFT:${code.toUpperCase()}` });
const answersTag = (sessionId: string) => ({ type: T, id: `ANSWERS:${sessionId}` });
const itemTag = (code: string) => ({ type: T, id: code.toUpperCase() });
const listTag = { type: T, id: "LIST" } as const;

export const roadmapV2FlowAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    // ── drafts ──────────────────────────────────────────────────────────────────────────────────
    getRoadmapDrafts: builder.query<{ drafts: RoadmapDraftRow[] }, { archived?: boolean } | void>({
      query: arg => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFTS,
        method: HttpMethod.GET,
        params: arg && arg.archived ? { archived: "1" } : undefined,
      }),
      providesTags: [draftsTag],
    }),

    getRoadmapDraft: builder.query<RoadmapDraftDetail, string>({
      query: code => ({ url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT(code), method: HttpMethod.GET }),
      providesTags: (_result, _error, code) => [draftTag(code)],
    }),

    createRoadmapDraft: builder.mutation<RoadmapDraftDetail, RoadmapDraftCreate>({
      query: body => ({ url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFTS, method: HttpMethod.POST, body }),
      invalidatesTags: [draftsTag],
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          // The page navigates to the new code next; hand it the draft so it doesn't load twice.
          await dispatch(roadmapV2FlowAPI.util.upsertQueryData("getRoadmapDraft", data.code, data));
        } catch {
          // The caller shows the failure.
        }
      },
    }),

    patchRoadmapDraft: builder.mutation<
      RoadmapDraftPatchResult,
      { code: string; patch: RoadmapDraftPatch }
    >({
      query: ({ code, patch }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT(code),
        method: HttpMethod.PATCH,
        body: patch,
      }),
      invalidatesTags: [draftsTag],
      async onQueryStarted({ code, patch }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            roadmapV2FlowAPI.util.updateQueryData("getRoadmapDraft", code, draft => {
              if (patch.text !== undefined) draft.text = patch.text;
              draft.title = data.title;
              draft.version = data.version;
              draft.savedAt = data.savedAt;
              // Editing away a quoted sentence reopens its check on the server; the next turn
              // or reload brings the detail. The counter moves now.
              draft.checksMet = data.checksMet;
              draft.checksTotal = data.checksTotal;
              if (data.readiness) {
                draft.readiness = data.readiness;
                draft.canSubmit = data.readiness.ready;
              }
            }),
          );
        } catch {
          // Autosave retries on its own; the page keeps the text.
        }
      },
    }),

    discardRoadmapDraft: builder.mutation<void, string>({
      query: code => ({ url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT(code), method: HttpMethod.DELETE }),
      invalidatesTags: [draftsTag],
    }),

    /** Archive my own draft: it leaves the list until restored. */
    archiveRoadmapDraft: builder.mutation<RoadmapDraftDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_ARCHIVE(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [draftsTag, draftTag(code)],
    }),

    restoreRoadmapDraft: builder.mutation<RoadmapDraftDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_RESTORE(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [draftsTag, draftTag(code)],
    }),

    /** No answer = Check my idea. A repeated idempotencyKey returns the draft without a second turn. */
    roadmapDraftTurn: builder.mutation<
      RoadmapDraftDetail,
      { code: string; answer?: string; idempotencyKey?: string }
    >({
      query: ({ code, answer, idempotencyKey }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_TURN(code),
        method: HttpMethod.POST,
        body: {
          ...(answer !== undefined ? { answer } : {}),
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      }),
      invalidatesTags: [draftsTag],
      onQueryStarted: (arg, api) => writeDraft(arg.code, api),
    }),

    reopenRoadmapDraftCheck: builder.mutation<
      RoadmapDraftDetail,
      { code: string; checkId: string }
    >({
      query: ({ code, checkId }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_REOPEN_CHECK(code, checkId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [draftsTag],
      onQueryStarted: (arg, api) => writeDraft(arg.code, api),
    }),

    /** Turns the interview's proposed slices into sibling drafts. Idempotent: a second call returns the same split. */
    splitRoadmapDraft: builder.mutation<RoadmapDraftDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_SPLIT(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [draftsTag],
      onQueryStarted: (code, api) => writeDraft(code, api),
    }),

    getRoadmapDraftSimilar: builder.query<
      { matches: RoadmapSimilarIdea[] },
      { code: string; text: string }
    >({
      // `text` is only part of the cache key: a new key per settled text refetches.
      query: ({ code }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_SIMILAR(code),
        method: HttpMethod.GET,
      }),
      keepUnusedDataFor: 30,
    }),

    addRoadmapDraftTo: builder.mutation<RoadmapAddToResult, { code: string; target: string }>({
      query: ({ code, target }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_ADD_TO(code, target),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { code, target }) => [
        draftsTag,
        draftTag(code),
        itemTag(target),
        listTag,
      ],
    }),

    /** Owner only: raise this draft's assistant allowance so the interview can carry on. */
    raiseRoadmapDraftIdeaCap: builder.mutation<
      RoadmapDraftDetail,
      { code: string; ideaCeilingUsd: number }
    >({
      query: ({ code, ideaCeilingUsd }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_IDEA_CAP(code),
        method: HttpMethod.POST,
        body: { ideaCeilingUsd },
      }),
      invalidatesTags: [draftsTag],
      onQueryStarted: (arg, api) => writeDraft(arg.code, api),
    }),

    // The title is what the page previewed (US-08), sent so what is filed is what was shown;
    // `choice` picks what the summary says (audit rec. 6). `skipAgentCheck` is the Owner's way
    // past a dead idea agent (US-05).
    submitRoadmapDraft: builder.mutation<
      RoadmapSubmitResult,
      {
        code: string;
        title?: string;
        goalId?: string;
        choice?: RoadmapSubmitChoice;
        skipAgentCheck?: boolean;
      }
    >({
      query: ({ code, title, goalId, choice, skipAgentCheck }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_SUBMIT(code),
        method: HttpMethod.POST,
        body: {
          ...(title ? { title } : {}),
          ...(goalId ? { goalId } : {}),
          ...(choice ?? {}),
          ...(skipAgentCheck ? { skipAgentCheck: true } : {}),
        },
      }),
      // The draft page hands the answer to the idea page itself, after the Submit motion plays
      // (the dashed outline turns solid first), so the swap never cuts it short.
      invalidatesTags: [draftsTag, listTag],
    }),

    roadmapDictate: builder.mutation<RoadmapDictationResult, FormData>({
      query: body => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.DICTATION,
        method: HttpMethod.POST,
        body,
      }),
    }),

    // ── review and lead (Owner) ─────────────────────────────────────────────────────────────────
    reviewRoadmapItem: builder.mutation<
      RoadmapReviewResult,
      { code: string } & RoadmapReviewRequest
    >({
      query: ({ code, ...body }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.REVIEW(code),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    reviewRoadmapBatch: builder.mutation<RoadmapBatchReviewResult, RoadmapBatchReviewItem[]>({
      query: items => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.REVIEW_BATCH,
        method: HttpMethod.POST,
        body: { items },
      }),
      invalidatesTags: (_r, _e, items) => [listTag, ...items.map(i => itemTag(i.code))],
    }),

    undoRoadmapReview: builder.mutation<{ items: RoadmapItemRow[] }, string>({
      query: undoToken => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.REVIEW_UNDO,
        method: HttpMethod.POST,
        body: { undoToken },
      }),
      invalidatesTags: result => [listTag, ...(result?.items ?? []).map(i => itemTag(i.code))],
    }),

    setRoadmapLead: builder.mutation<RoadmapItemDetail, { code: string } & RoadmapLeadRequest>({
      query: ({ code, ...body }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.LEAD(code),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    getRoadmapLeadSuggestions: builder.query<RoadmapLeadSuggestions, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.LEAD_SUGGESTIONS(code),
        method: HttpMethod.GET,
      }),
      keepUnusedDataFor: 60,
    }),

    getRoadmapItemSimilar: builder.query<{ matches: RoadmapSimilarIdea[] }, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.ITEM_SIMILAR(code),
        method: HttpMethod.GET,
      }),
      keepUnusedDataFor: 120,
    }),

    startRoadmapPlanning: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.START_PLANNING(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag],
    }),

    /** Take up the plan interview nobody holds (an Owner, or the idea's author). */
    takeRoadmapPlanning: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.TAKE_PLANNING(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag],
    }),

    /** The holder hands the plan interview back, part-way through. */
    releaseRoadmapPlanning: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.RELEASE_PLANNING(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag],
    }),

    /** The author, before starting: ask the Owners to run the plan interview instead. */
    askRoadmapOwnerToPlan: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.ASK_OWNER_TO_PLAN(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag],
    }),

    /** Opens the conversation on an older idea that has none, so it can take comments. */
    openRoadmapConversation: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.OPEN_CONVERSATION(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code)],
    }),

    /** An Owner closes (`closed: true`) or reopens the plan. A builder is assigned only once it is closed. */
    setRoadmapPlanClosed: builder.mutation<RoadmapItemDetail, { code: string; closed: boolean }>({
      query: ({ code, closed }) => ({
        url: closed
          ? ApiEndpoints.ROADMAP_V2_FLOW.CLOSE_PLAN(code)
          : ApiEndpoints.ROADMAP_V2_FLOW.REOPEN_PLAN(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    /** The assigned builder: build with the Builder agent here, or outside it. Switchable. */
    setRoadmapBuildMode: builder.mutation<
      RoadmapItemDetail,
      { code: string; mode: RoadmapBuildMode }
    >({
      query: ({ code, mode }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.BUILD_MODE(code),
        method: HttpMethod.POST,
        body: { mode },
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    /** The assigned builder (or an Owner) marks it Released. Nothing marks it automatically. */
    markRoadmapReleased: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.MARK_RELEASED(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag, TAG_TYPES.ROADMAP_PAIR_NEXT],
    }),

    /**
     * The card's stage menu: show the idea in this stage whatever its facts say, or null for Auto.
     * Idea role and up. It changes only the stage shown and filtered on, never what anyone can do.
     */
    setRoadmapItemStage: builder.mutation<
      RoadmapItemDetail,
      { code: string; stage: RoadmapIdeaStage | null }
    >({
      query: ({ code, stage }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SET_STAGE(code),
        method: HttpMethod.POST,
        body: { stage },
      }),
      // An archived, released or not-pursuing idea leaves the Prioritize board, so it refetches too.
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag, TAG_TYPES.ROADMAP_PAIR_NEXT],
    }),

    /** US-35: link pull requests by hand (the builder or an Owner). Linking never releases it. */
    linkRoadmapPrs: builder.mutation<unknown, { code: string; prs: string[] }>({
      query: ({ code, prs }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.LINKED_PRS(code),
        method: HttpMethod.POST,
        body: { prs },
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    /** US-35: unlink a pull request that isn't the idea's work; it isn't linked again by its code. */
    unlinkRoadmapPr: builder.mutation<unknown, { code: string; pr: string }>({
      query: ({ code, pr }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.UNLINK_PR(code),
        method: HttpMethod.POST,
        body: { pr },
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    /** US-39: record what was observed for a released idea's manual success measure. */
    recordRoadmapOutcome: builder.mutation<
      RoadmapItemDetail,
      { code: string; dueDate: string; observed: string }
    >({
      query: ({ code, dueDate, observed }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.OUTCOME(code),
        method: HttpMethod.POST,
        body: { dueDate, observed },
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    // ── P3b: answers, comments, settling ────────────────────────────────────────────────────────
    getRoadmapSessionAnswers: builder.query<RoadmapSessionAnswers, string>({
      query: sessionId => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SESSION_ANSWERS(sessionId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, sessionId) => [answersTag(sessionId)],
    }),

    postRoadmapAnswer: builder.mutation<
      { post: RoadmapConversationPost; question: RoadmapQuestionAnswers },
      RoadmapAnswerRequest
    >({
      query: ({ sessionId, ...body }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SESSION_ANSWERS(sessionId),
        method: HttpMethod.POST,
        body,
      }),
      async onQueryStarted({ sessionId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            roadmapV2FlowAPI.util.updateQueryData("getRoadmapSessionAnswers", sessionId, draft => {
              replaceQuestion(draft, data.question);
            }),
          );
        } catch {
          // The card keeps the answer with Retry.
        }
      },
    }),

    postRoadmapComment: builder.mutation<{ post: RoadmapConversationPost }, RoadmapCommentRequest>({
      query: ({ sessionId, ...body }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SESSION_COMMENTS(sessionId),
        method: HttpMethod.POST,
        body,
      }),
      async onQueryStarted({ sessionId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            roadmapV2FlowAPI.util.updateQueryData("getRoadmapSessionAnswers", sessionId, draft => {
              if (!Array.isArray(draft.comments)) draft.comments = [];
              if (!draft.comments.some(c => c.id === data.post.id)) draft.comments.push(data.post);
            }),
          );
        } catch {
          // The comment stays in place with Retry.
        }
      },
    }),

    chooseRoadmapAnswer: builder.mutation<
      { question: RoadmapQuestionAnswers },
      { sessionId: string; postId: string; idempotencyKey?: string }
    >({
      query: ({ sessionId, postId, idempotencyKey }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SESSION_USE_ANSWER(sessionId, postId),
        method: HttpMethod.POST,
        body: idempotencyKey ? { idempotencyKey } : {},
      }),
      async onQueryStarted({ sessionId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            roadmapV2FlowAPI.util.updateQueryData("getRoadmapSessionAnswers", sessionId, draft => {
              replaceQuestion(draft, data.question);
            }),
          );
        } catch {
          // The card shows the failure.
        }
      },
    }),
  }),
});

/** Put a server QuestionAnswers into the cached list (in place, or appended). */
const replaceQuestion = (draft: RoadmapSessionAnswers, question: RoadmapQuestionAnswers) => {
  if (!Array.isArray(draft.questions)) draft.questions = [];
  const index = draft.questions.findIndex(q => q.questionId === question.questionId);
  if (index === -1) draft.questions.push(question);
  else draft.questions[index] = question;
};

/** A draft write answers with the whole draft: it becomes the cached draft. */
const writeDraft = async (
  code: string,
  {
    dispatch,
    queryFulfilled,
  }: {
    dispatch: (action: unknown) => unknown;
    queryFulfilled: Promise<{ data: RoadmapDraftDetail }>;
  },
) => {
  try {
    const { data } = await queryFulfilled;
    await dispatch(roadmapV2FlowAPI.util.upsertQueryData("getRoadmapDraft", code, data));
  } catch {
    // The caller shows the failure.
  }
};

export const {
  useGetRoadmapDraftsQuery,
  useGetRoadmapDraftQuery,
  useCreateRoadmapDraftMutation,
  usePatchRoadmapDraftMutation,
  useDiscardRoadmapDraftMutation,
  useArchiveRoadmapDraftMutation,
  useRestoreRoadmapDraftMutation,
  useRoadmapDraftTurnMutation,
  useReopenRoadmapDraftCheckMutation,
  useSplitRoadmapDraftMutation,
  useGetRoadmapDraftSimilarQuery,
  useAddRoadmapDraftToMutation,
  useSubmitRoadmapDraftMutation,
  useRaiseRoadmapDraftIdeaCapMutation,
  useRoadmapDictateMutation,
  useReviewRoadmapItemMutation,
  useReviewRoadmapBatchMutation,
  useUndoRoadmapReviewMutation,
  useSetRoadmapLeadMutation,
  useGetRoadmapLeadSuggestionsQuery,
  useGetRoadmapItemSimilarQuery,
  useStartRoadmapPlanningMutation,
  useTakeRoadmapPlanningMutation,
  useReleaseRoadmapPlanningMutation,
  useAskRoadmapOwnerToPlanMutation,
  useSetRoadmapPlanClosedMutation,
  useOpenRoadmapConversationMutation,
  useSetRoadmapBuildModeMutation,
  useMarkRoadmapReleasedMutation,
  useSetRoadmapItemStageMutation,
  useLinkRoadmapPrsMutation,
  useUnlinkRoadmapPrMutation,
  useRecordRoadmapOutcomeMutation,
  useGetRoadmapSessionAnswersQuery,
  usePostRoadmapAnswerMutation,
  usePostRoadmapCommentMutation,
  useChooseRoadmapAnswerMutation,
} = roadmapV2FlowAPI;
