import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Decisions, the one inbox: a card any agent posts, shown one at a time. It carries its
 * recommendation, a consequence per option and a source link. ally-be
 * `src/product-hub/decision-cards`.
 */
export type HubDecisionPriority = "blocking" | "normal" | "low";

export interface HubDecisionCardOption {
  key: string;
  label: string;
  consequence: string;
  recommended?: boolean;
}

export interface HubDecisionCard {
  id: string;
  /** Which agent asked: strategy, pm_agent, bug_hunter, hub_agent, agents_v2 or other. */
  source: string;
  title: string;
  context: string;
  options: HubDecisionCardOption[];
  recommendedKey: string;
  recommendedReason: string;
  sources: { label: string; url: string }[];
  allowFreeText: boolean;
  priority: HubDecisionPriority;
  status: "open" | "answered" | "withdrawn";
  answer: { optionKey?: string; text?: string } | null;
  answeredAt: string | null;
  createdAt: string;
}

export interface HubDecisionNext {
  card: HubDecisionCard | null;
  /** "Card {position} of {total}". */
  position: number;
  total: number;
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubDecisionCardsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubDecisionNext: builder.query<HubDecisionNext, void>({
      query: () => ({ url: P.DECISION_CARD_NEXT, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubDecisionCount: builder.query<{ count: number }, void>({
      query: () => ({ url: P.DECISION_CARD_COUNT, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubDecisionHistory: builder.query<HubDecisionCard[], void>({
      query: () => ({ url: P.DECISION_CARD_HISTORY, method: HttpMethod.GET }),
      providesTags: all,
    }),
    answerHubDecisionCard: builder.mutation<
      HubDecisionCard,
      { id: string; optionKey?: string; text?: string }
    >({
      query: ({ id, ...body }) => ({
        url: P.DECISION_CARD_ACT(id, "answer"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    skipHubDecisionCard: builder.mutation<{ ok: boolean }, string>({
      query: id => ({ url: P.DECISION_CARD_ACT(id, "skip"), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    reopenHubDecisionCard: builder.mutation<HubDecisionCard, string>({
      query: id => ({ url: P.DECISION_CARD_ACT(id, "reopen"), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
  }),
});

export const {
  useGetHubDecisionNextQuery,
  useGetHubDecisionCountQuery,
  useGetHubDecisionHistoryQuery,
  useAnswerHubDecisionCardMutation,
  useSkipHubDecisionCardMutation,
  useReopenHubDecisionCardMutation,
} = productHubDecisionCardsApi;
