import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  AssistantApplyWaitingResult,
  AssistantConfigSnapshot,
  AssistantCopilotChange,
  AssistantWaitingChange,
} from "@types";

import { baseAPI } from "./baseApi";

const changed = (chatbotId: string) => [
  { type: TAG_TYPES.ASSISTANT_CONFIG, id: chatbotId },
  { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
  TAG_TYPES.BOT_DRAFT,
];

/**
 * The assistant workspace (book plan P6): the form's reads and writes through the config registry,
 * "Waiting to go live" with Apply all and Discard, Restore, and whether the copilot is on.
 */
export const assistantWorkspaceAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAssistantCopilotStatus: builder.query<{ enabled: boolean }, void>({
      query: () => ({ url: ApiEndpoints.ASSISTANT_COPILOT.STATUS, method: HttpMethod.GET }),
    }),

    getAssistantConfig: builder.query<AssistantConfigSnapshot, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CONFIG(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [{ type: TAG_TYPES.ASSISTANT_CONFIG, id: chatbotId }],
    }),

    saveAssistantConfigField: builder.mutation<
      AssistantCopilotChange,
      { chatbotId: string; field: string; value: unknown; version?: string; confirmed?: boolean }
    >({
      query: ({ chatbotId, field, value, version, confirmed }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.CONFIG_FIELD(chatbotId, field),
        method: HttpMethod.PATCH,
        body: { value, version, confirmed },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    /** SS1 S11: a draft session script's problems, without saving it. */
    checkSessionScript: builder.mutation<
      { problems: { path: string; message: string }[] },
      { chatbotId: string; session: unknown }
    >({
      query: ({ chatbotId, session }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.SESSION_CHECK(chatbotId),
        method: HttpMethod.POST,
        body: { session },
      }),
    }),

    /** SS1 S11: an owner signs off the saved session as reviewed. */
    signOffSession: builder.mutation<
      { eventId: string; version: string; after: unknown; staged: boolean },
      { chatbotId: string; version?: string }
    >({
      query: ({ chatbotId, version }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.SESSION_SIGN_OFF(chatbotId),
        method: HttpMethod.POST,
        body: version ? { version } : {},
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    setAssistantCostLock: builder.mutation<
      { costLocked: boolean },
      { chatbotId: string; locked: boolean }
    >({
      query: ({ chatbotId, locked }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.COST_LOCK(chatbotId),
        method: HttpMethod.PUT,
        body: { locked },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    getAssistantWaitingChanges: builder.query<AssistantWaitingChange[], string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.WAITING(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => [
        { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
      ],
    }),

    applyAssistantWaitingChanges: builder.mutation<
      AssistantApplyWaitingResult,
      { chatbotId: string; ids?: string[] }
    >({
      query: ({ chatbotId, ids }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.APPLY_WAITING(chatbotId),
        method: HttpMethod.POST,
        body: ids?.length ? { ids } : {},
      }),
      // Good Bots phase 2: Apply puts the copilot's waiting passages in the knowledge book.
      invalidatesTags: (_r, _e, { chatbotId }) => [
        ...changed(chatbotId),
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:book` },
        // FX21 TA-4: a held setting (who can chat) is written to the home and the page.
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:home` },
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:page` },
      ],
    }),

    discardAssistantWaitingChange: builder.mutation<
      AssistantCopilotChange,
      { chatbotId: string; eventId: string }
    >({
      query: ({ chatbotId, eventId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.DISCARD(chatbotId, eventId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    restoreAssistantChange: builder.mutation<
      AssistantCopilotChange,
      { chatbotId: string; eventId: string }
    >({
      query: ({ chatbotId, eventId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.RESTORE(chatbotId, eventId),
        method: HttpMethod.POST,
        body: {},
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),
  }),
});

export const {
  useGetAssistantCopilotStatusQuery,
  useGetAssistantConfigQuery,
  useSaveAssistantConfigFieldMutation,
  useSetAssistantCostLockMutation,
  useCheckSessionScriptMutation,
  useSignOffSessionMutation,
  useGetAssistantWaitingChangesQuery,
  useApplyAssistantWaitingChangesMutation,
  useDiscardAssistantWaitingChangeMutation,
  useRestoreAssistantChangeMutation,
} = assistantWorkspaceAPI;
