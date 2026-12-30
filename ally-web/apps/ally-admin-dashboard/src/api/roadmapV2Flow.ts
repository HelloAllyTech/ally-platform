import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { RoadmapIdeaStage, RoadmapItemDetail } from "../types/roadmapV2";
import type {
  RoadmapAnswerRequest,
  RoadmapCommentRequest,
  RoadmapConversationPost,
  RoadmapDictationResult,
  RoadmapLeadRequest,
  RoadmapQuestionAnswers,
  RoadmapReviewRequest,
  RoadmapReviewResult,
  RoadmapSessionAnswers,
} from "../types/roadmapV2Flow";

/**
 * Roadmap v2's idea flow (P3 contract): dictation, the Owner's review and lead,
 * and the answers and comments on a shared plan session.
 *
 * Tags reuse Roadmap v2's one tag type with their own ids, so nothing here needs a new entry in
 * the shared tag list: `ANSWERS:<sessionId>`. Review and lead
 * calls invalidate the idea and the lists, exactly as an item-changed socket event would.
 */
const T = TAG_TYPES.ROADMAP_V2_ITEMS;
const answersTag = (sessionId: string) => ({ type: T, id: `ANSWERS:${sessionId}` });
const itemTag = (code: string) => ({ type: T, id: code.toUpperCase() });
const listTag = { type: T, id: "LIST" } as const;

export const roadmapV2FlowAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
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

    setRoadmapLead: builder.mutation<RoadmapItemDetail, { code: string } & RoadmapLeadRequest>({
      query: ({ code, ...body }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.LEAD(code),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
    }),

    /** Opens the conversation on an older idea that has none, so it can take comments. */
    openRoadmapConversation: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.OPEN_CONVERSATION(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code)],
    }),

    /** The assigned builder (or an Owner) marks it Released. Nothing marks it automatically. */
    markRoadmapReleased: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.MARK_RELEASED(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag],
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
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag],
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

export const {
  useRoadmapDictateMutation,
  useReviewRoadmapItemMutation,
  useSetRoadmapLeadMutation,
  useOpenRoadmapConversationMutation,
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
