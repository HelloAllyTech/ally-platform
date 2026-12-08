import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Idea agent's interview on an idea's Opportunity case (docs/product-hub/chunks/chunk-06.md;
 * CHUNK-06-NOTES.md). ally-be `src/product-hub/interview`, `/v1/product-hub/ideas/:id/interview*`.
 * Owner only, behind the per-user `product_hub` toggle. One card waits at a time; answering, Not
 * sure or Skip starts a quick pass that grades and asks the next card in the background, so the
 * view says `working` until it has.
 *
 * Shares the ideas' cache tag: an answer can lock the case, which changes the pieces and My ideas.
 */

export type HubQuestionStatus = "asked" | "answered" | "not_sure" | "skipped" | "withdrawn";

export interface HubQuestionCard {
  id: string;
  text: string;
  why: string;
  /** What research already found, when the card asks the owner to confirm it. */
  researchNote: string | null;
  format: string;
  /** Quick picks; the owner can always write their own words instead. */
  options: { label: string; consequence?: string }[];
  checks: { key: string; label: string }[];
  status: HubQuestionStatus;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
}

export interface HubInterview {
  ideaId: string;
  ideaState: string;
  piece: { id: string; name: string; state: "open" | "locked"; checks: number; met: number } | null;
  waitingFor: "start" | "type" | null;
  working: boolean;
  lastRun: {
    pass: "fast" | "deep";
    status: "running" | "finished" | "budget_spent" | "failed";
    error: string | null;
    outcome: Record<string, unknown> | null;
    finishedAt: string | null;
  } | null;
  current: HubQuestionCard | null;
  history: HubQuestionCard[];
  research: {
    criterionKey: string;
    check: string;
    text: string;
    sourceLabel: string;
    sourceRef: string | null;
    outcome: "answered" | "partly";
  }[];
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);
const q = ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW_QUESTION;

export const productHubInterviewApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubInterview: builder.query<HubInterview, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    startHubInterview: builder.mutation<HubInterview, string>({
      query: id => ({
        url: `${ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(id)}/start`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    answerHubQuestion: builder.mutation<
      HubInterview,
      { ideaId: string; questionId: string; answer: string }
    >({
      query: ({ ideaId, questionId, answer }) => ({
        url: q(ideaId, questionId, "answer"),
        method: HttpMethod.POST,
        body: { answer },
      }),
      invalidatesTags: onSuccess,
    }),
    notSureHubQuestion: builder.mutation<
      HubInterview,
      { ideaId: string; questionId: string; note?: string }
    >({
      query: ({ ideaId, questionId, note }) => ({
        url: q(ideaId, questionId, "not-sure"),
        method: HttpMethod.POST,
        body: note ? { note } : {},
      }),
      invalidatesTags: onSuccess,
    }),
    skipHubQuestion: builder.mutation<HubInterview, { ideaId: string; questionId: string }>({
      query: ({ ideaId, questionId }) => ({
        url: q(ideaId, questionId, "skip"),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetHubInterviewQuery,
  useStartHubInterviewMutation,
  useAnswerHubQuestionMutation,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
} = productHubInterviewApi;
