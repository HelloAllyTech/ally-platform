import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * OX1 §3–§4: exact answers' drafts and "Questions it can't answer yet". Exact answers themselves
 * are read and written through the config registry (`exactAnswers`), like every other field.
 */
export interface AssistantGap {
  /** `q:<id>,…` (from real chats) or `case:<id>` (predicted). */
  id: string;
  kind: "real" | "predicted";
  question: string;
  /** Times asked in the last 30 days (real only). */
  count: number;
  /** Personal details were hidden. */
  masked: boolean;
  lastAt: string | null;
}

export interface AssistantGapsView {
  gaps: AssistantGap[];
  live: boolean;
}

export type ExactAnswerLanguage = "en" | "hi" | "hi-latn";

export interface ExactAnswerItem {
  id: string;
  question: string;
  wordings: string[];
  answers: Partial<Record<ExactAnswerLanguage, string>> & { en: string };
  on: boolean;
  origin?: string;
}

export interface ExactAnswerDraft {
  wordings: string[];
  answers: { hi?: string; "hi-latn"?: string };
  dropped: number;
}

const GAPS = (chatbotId: string) => `/v1/chatbots/${chatbotId}/gaps`;
const DRAFT = (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/exact-answers/draft`;

const gapsTag = (chatbotId: string) => ({ type: TAG_TYPES.SCORECARD, id: `gaps:${chatbotId}` });
const changed = (chatbotId: string) => [
  gapsTag(chatbotId),
  { type: TAG_TYPES.ASSISTANT_CONFIG, id: chatbotId },
  { type: TAG_TYPES.ASSISTANT_CHANGE_HISTORY, id: chatbotId },
  TAG_TYPES.BOT_DRAFT,
  TAG_TYPES.SCORECARD,
  // The "changes waiting" header reads pending changes, cached under CHECKLIST.
  TAG_TYPES.CHECKLIST,
];

export const assistantGapsAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAssistantGaps: builder.query<AssistantGapsView, string>({
      query: chatbotId => ({ url: GAPS(chatbotId), method: HttpMethod.GET }),
      providesTags: (_r, _e, chatbotId) => [gapsTag(chatbotId)],
    }),

    answerAssistantGap: builder.mutation<
      { ok: true; remaining: number },
      { chatbotId: string; gapId: string; text: string; question?: string }
    >({
      query: ({ chatbotId, ...body }) => ({
        url: `${GAPS(chatbotId)}/answer`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    declineAssistantGap: builder.mutation<
      { ok: true; remaining: number },
      { chatbotId: string; gapId: string }
    >({
      query: ({ chatbotId, gapId }) => ({
        url: `${GAPS(chatbotId)}/decline`,
        method: HttpMethod.POST,
        body: { gapId },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => changed(chatbotId),
    }),

    dismissAssistantGap: builder.mutation<
      { ok: true },
      { chatbotId: string; gapId: string; undo?: boolean }
    >({
      query: ({ chatbotId, gapId, undo }) => ({
        url: `${GAPS(chatbotId)}/dismiss`,
        method: HttpMethod.POST,
        body: undo ? { gapId, undo: true } : { gapId },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [gapsTag(chatbotId), TAG_TYPES.SCORECARD],
    }),

    draftExactAnswer: builder.mutation<
      ExactAnswerDraft,
      {
        chatbotId: string;
        question: string;
        answer: string;
        answerLanguage?: ExactAnswerLanguage;
        need: ("wordings" | "hi" | "hinglish")[];
      }
    >({
      query: ({ chatbotId, ...body }) => ({
        url: DRAFT(chatbotId),
        method: HttpMethod.POST,
        body,
      }),
    }),
  }),
});

export const {
  useGetAssistantGapsQuery,
  useAnswerAssistantGapMutation,
  useDeclineAssistantGapMutation,
  useDismissAssistantGapMutation,
  useDraftExactAnswerMutation,
} = assistantGapsAPI;
