import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  CopilotPassage,
  FirstWinView,
  InterviewMode,
  InterviewResponse,
  InterviewState,
  InterviewUnlockReason,
} from "@types";

import { baseAPI } from "./baseApi";

const tag = (chatbotId: string) => [{ type: TAG_TYPES.ASSISTANT_INTERVIEW, id: chatbotId }];

/**
 * The interview on the saved copilot (book plan P5): its state, starting it, the emergency exit,
 * "Finish for now", and the first win (B10). The turns themselves go through the copilot's SSE
 * stream with an `interview` step attached.
 */
export const assistantInterviewAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAssistantInterview: builder.query<InterviewResponse, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.INTERVIEW(chatbotId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, chatbotId) => tag(chatbotId),
    }),

    startAssistantInterview: builder.mutation<
      { enabled: boolean; state: InterviewState | null },
      { chatbotId: string; mode: InterviewMode }
    >({
      query: ({ chatbotId, mode }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.INTERVIEW_START(chatbotId),
        method: HttpMethod.POST,
        body: { mode },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        ...tag(chatbotId),
        { type: TAG_TYPES.ASSISTANT_COPILOT_THREAD, id: chatbotId },
      ],
    }),

    exitAssistantInterview: builder.mutation<
      { state: InterviewState },
      { chatbotId: string; reason: Extract<InterviewUnlockReason, "ai_unavailable" | "credits"> }
    >({
      query: ({ chatbotId, reason }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.INTERVIEW_EXIT(chatbotId),
        method: HttpMethod.POST,
        body: { reason },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => tag(chatbotId),
    }),

    finishAssistantInterview: builder.mutation<{ state: InterviewState }, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.INTERVIEW_FINISH(chatbotId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, chatbotId) => tag(chatbotId),
    }),

    /** The newest source and how much of it is ready. Free; polled while it is read. */
    getFirstWinStatus: builder.query<FirstWinView, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.FIRST_WIN(chatbotId),
        method: HttpMethod.GET,
      }),
    }),

    /** Three questions the new source can already answer. Behind the credits gate. */
    writeFirstWinQuestions: builder.mutation<FirstWinView, string>({
      query: chatbotId => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.FIRST_WIN_QUESTIONS(chatbotId),
        method: HttpMethod.POST,
      }),
    }),

    getCopilotPassage: builder.query<
      { passage: CopilotPassage | null },
      { chatbotId: string; chunkId: string }
    >({
      query: ({ chatbotId, chunkId }) => ({
        url: ApiEndpoints.ASSISTANT_COPILOT.PASSAGE(chatbotId, chunkId),
        method: HttpMethod.GET,
      }),
    }),
  }),
});

export const {
  useGetAssistantInterviewQuery,
  useLazyGetAssistantInterviewQuery,
  useStartAssistantInterviewMutation,
  useExitAssistantInterviewMutation,
  useFinishAssistantInterviewMutation,
  useGetFirstWinStatusQuery,
  useWriteFirstWinQuestionsMutation,
  useLazyGetCopilotPassageQuery,
} = assistantInterviewAPI;
