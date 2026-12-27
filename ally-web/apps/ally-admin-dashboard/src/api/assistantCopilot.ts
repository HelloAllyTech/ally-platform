import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  AssistantChangeHistoryRow,
  AssistantCopilotActionLogEntry,
  AssistantCopilotBeforeAfter,
  AssistantCopilotCatchUp,
  AssistantCopilotChange,
  AssistantCopilotCheckStatus,
  AssistantCopilotExplain,
  AssistantCopilotHeadsUp,
  AssistantCopilotThread,
  AssistantMistakesView,
  AiCostCard,
  CopilotModelParts,
} from "@types";

import { baseAPI } from "./baseApi";

/**
 * The assistant copilot's non-streaming surface (book plan P4). The turn itself is an SSE stream
 * driven by `useAssistantCopilotStream`. The thread is on the server, so a refresh or another
 * device reads the same conversation.
 */
export const assistantCopilotAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAssistantCopilotThread: builder.query<AssistantCopilotThread, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.THREAD(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_COPILOT_THREAD, id: chatbotId },
      ],
    }),

    answerAssistantCopilotConfirmation: builder.mutation<
      {
        accepted: boolean;
        change: AssistantCopilotChange | null;
        beforeAfter?: AssistantCopilotBeforeAfter;
        /** Good Bots phase 3: mistakes the approved change brought in. */
        headsUps?: AssistantCopilotHeadsUp[];
      },
      { chatbotId: string; confirmationId: string; accept: boolean }
    >({
      query: ({ chatbotId, confirmationId, accept }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CONFIRMATION(chatbotId, confirmationId),
        method: HttpMethod.POST,
        body: { accept },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
        // S-201: a card can make, change or delete a list; the Lists screen reads them again.
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:lists` },
      ],
    }),

    // Good Bots phase 3: a card's Why? link (the reviewed explainer; code, no model).
    getAssistantCopilotExplain: builder.query<
      { explain: AssistantCopilotExplain | null },
      { chatbotId: string; field?: string; lever?: string; topic?: string }
    >({
      query: ({ chatbotId, field, lever, topic }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.EXPLAIN(chatbotId),
        method: HttpMethod.GET,
        params: {
          ...(field ? { field } : {}),
          ...(lever ? { lever } : {}),
          ...(topic ? { topic } : {}),
        },
      }),
    }),

    // Good Bots phase 3: the mistakes checklist, and Leave it with a reason History keeps.
    // Good Bots phase 3, Check mode: the week's counts and what the copilot may read.
    getAssistantCopilotCheck: builder.query<AssistantCopilotCheckStatus, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CHECK(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_COPILOT_CHECK, id: chatbotId },
      ],
    }),
    setAssistantCopilotReading: builder.mutation<
      AssistantCopilotCheckStatus,
      { chatbotId: string; on: boolean }
    >({
      query: ({ chatbotId, on }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CHECK_READING(chatbotId),
        method: HttpMethod.PATCH,
        body: { on },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.ASSISTANT_COPILOT_CHECK, id: chatbotId },
      ],
    }),
    addAssistantCopilotReviewNotice: builder.mutation<AssistantCopilotCheckStatus, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CHECK_REVIEW_NOTICE(chatbotId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_COPILOT_CHECK, id: chatbotId },
      ],
    }),

    getAssistantMistakes: builder.query<AssistantMistakesView, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.MISTAKES(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [{ type: TAG_TYPES.ASSISTANT_MISTAKES, id: chatbotId }],
    }),

    leaveAssistantMistake: builder.mutation<
      AssistantMistakesView,
      { chatbotId: string; key: string; reason: string }
    >({
      query: ({ chatbotId, key, reason }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.LEAVE_MISTAKE(chatbotId, key),
        method: HttpMethod.POST,
        body: { reason },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.ASSISTANT_MISTAKES, id: chatbotId },
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    // OX1 §2: the self-test after Approve. Polled while it runs.
    getAssistantCopilotBeforeAfter: builder.query<
      { beforeAfter: AssistantCopilotBeforeAfter | null },
      { chatbotId: string; messageId: string; confirmationId: string }
    >({
      query: ({ chatbotId, messageId, confirmationId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.BEFORE_AFTER(chatbotId, messageId, confirmationId),
        method: HttpMethod.GET,
      }),
    }),

    // MESH4: the one section → part map. `enabled` false while the switches are off.
    getCopilotModelParts: builder.query<CopilotModelParts, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.MODEL_PARTS(chatbotId),
        method: HttpMethod.GET,
      }),
      // S-201: the parts list counts lists and sessions from this map, so a list made or deleted
      // on the Lists screen, or a change the Copilot applies, reads it again ("Lists (0)" stayed).
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:lists` },
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    // MESH4: a model or cost card as the server keeps it. A running test is polled.
    getCopilotAiCard: builder.query<
      AiCostCard,
      { chatbotId: string; messageId: string; cardId: string }
    >({
      query: ({ chatbotId, messageId, cardId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.AI_CARD(chatbotId, messageId, cardId),
        method: HttpMethod.GET,
      }),
    }),

    // MESH4: Run it, on a test the card priced first ($0.05 to $1). Creator only.
    runCopilotAiCard: builder.mutation<
      AiCostCard,
      { chatbotId: string; messageId: string; cardId: string }
    >({
      query: ({ chatbotId, messageId, cardId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.AI_CARD_RUN(chatbotId, messageId, cardId),
        method: HttpMethod.POST,
      }),
    }),

    // MESH4: Undo to last published. Stages the published AI and cost settings; publish finishes it.
    rollBackCopilotAi: builder.mutation<
      { nothing: boolean; staged?: boolean },
      { chatbotId: string; part?: string }
    >({
      query: ({ chatbotId, part }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.AI_ROLL_BACK(chatbotId),
        method: HttpMethod.POST,
        body: part ? { part } : {},
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.CREDITS, id: `recipe:${chatbotId}` },
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    deleteAssistantCopilotMessage: builder.mutation<
      { deleted: boolean },
      { chatbotId: string; messageId: string }
    >({
      query: ({ chatbotId, messageId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.MESSAGE(chatbotId, messageId),
        method: HttpMethod.DELETE,
      }),
    }),

    getAssistantCopilotCatchUp: builder.query<AssistantCopilotCatchUp, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CATCH_UP(chatbotId),
        method: HttpMethod.GET,
      }),
    }),

    getAssistantCopilotSinceLastVisit: builder.query<AssistantCopilotCatchUp | null, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.SINCE_LAST_VISIT(chatbotId),
        method: HttpMethod.GET,
      }),
    }),

    getAssistantChangeHistory: builder.query<AssistantChangeHistoryRow[], string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.HISTORY(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    getAssistantCopilotActionLog: builder.query<
      { entries: AssistantCopilotActionLogEntry[] },
      string
    >({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.ACTION_LOG(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    undoAssistantChange: builder.mutation<
      AssistantCopilotChange,
      { chatbotId: string; eventId: string }
    >({
      query: ({ chatbotId, eventId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.UNDO(chatbotId, eventId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
        { type: TAG_TYPES.ASSISTANT_CONFIG, id: chatbotId },
        // A knowledge row's Undo changes the book (P8).
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:book` },
        TAG_TYPES.BOT_DRAFT,
      ],
    }),

    /** Book plan P8: undo one knowledge operation by its id (the copilot's knowledge card). */
    undoAssistantKnowledgeOperation: builder.mutation<
      { operationId: string; undone: number },
      { chatbotId: string; operationId: string }
    >({
      query: ({ chatbotId, operationId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.UNDO_OPERATION(chatbotId, operationId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:book` },
        // Good Bots phase 2: undoing a passage waiting to go live changes what waits to publish.
        TAG_TYPES.BOT_DRAFT,
      ],
    }),
  }),
});

export const {
  useGetAssistantCopilotThreadQuery,
  useGetAssistantMistakesQuery,
  useGetAssistantCopilotCheckQuery,
  useSetAssistantCopilotReadingMutation,
  useAddAssistantCopilotReviewNoticeMutation,
  useLazyGetAssistantCopilotExplainQuery,
  useLeaveAssistantMistakeMutation,
  useAnswerAssistantCopilotConfirmationMutation,
  useGetAssistantCopilotBeforeAfterQuery,
  useGetCopilotModelPartsQuery,
  useGetCopilotAiCardQuery,
  useRunCopilotAiCardMutation,
  useRollBackCopilotAiMutation,
  useDeleteAssistantCopilotMessageMutation,
  useLazyGetAssistantCopilotCatchUpQuery,
  useGetAssistantCopilotSinceLastVisitQuery,
  useGetAssistantChangeHistoryQuery,
  useGetAssistantCopilotActionLogQuery,
  useUndoAssistantChangeMutation,
  useUndoAssistantKnowledgeOperationMutation,
} = assistantCopilotAPI;
