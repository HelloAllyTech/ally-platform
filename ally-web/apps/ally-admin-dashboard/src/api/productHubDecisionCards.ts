import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Decisions, the one inbox: a card any agent posts, shown one at a time. It carries its
 * recommendation, a consequence per option and a source link. ally-be
 * `src/product-hub/decision-cards`.
 */
export type HubDecisionPriority = "blocking" | "normal" | "low";

export type HubDecisionFormat =
  | "pick_one"
  | "yes_no"
  | "this_vs_that"
  | "pick_several"
  | "rank"
  | "scale"
  | "allocate";

export interface HubDecisionFormatConfig {
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  maxPicks?: number;
}

export interface HubDecisionCardOption {
  key: string;
  label: string;
  /** What picking it means; not every agent says. */
  consequence?: string;
  recommended?: boolean;
}

/** An answer, shaped by the card's format. */
export interface HubDecisionAnswer {
  optionKey?: string;
  optionKeys?: string[];
  order?: string[];
  value?: number;
  allocation?: Record<string, number>;
  text?: string;
  notSure?: boolean;
  confidence?: number;
}

export interface HubDecisionCard {
  id: string;
  /** Which agent asked: strategy, pm_agent, bug_hunter, hub_agent, agents_v2 or other. */
  source: string;
  title: string;
  context: string;
  format: HubDecisionFormat;
  formatConfig: HubDecisionFormatConfig | null;
  options: HubDecisionCardOption[];
  /** Null when the agent has no view (the Strategy Agent never argues for an option). */
  recommendedKey: string | null;
  recommendedReason: string | null;
  sources: { label: string; url: string }[];
  allowFreeText: boolean;
  allowNotSure: boolean;
  priority: HubDecisionPriority;
  status: "open" | "answered" | "withdrawn";
  answer: HubDecisionAnswer | null;
  answeredAt: string | null;
  /** Set when the agent could not take an earlier answer and the card came back. */
  resumeError?: string | null;
  createdAt: string;
}

/** A decided card, with whether it can be reopened (an agent that acted once cannot be asked again). */
export interface HubDecidedCard extends HubDecisionCard {
  canReopen: boolean;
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
    /** `exclude`: cards decided a moment ago, still waiting out their Undo. */
    getHubDecisionNext: builder.query<HubDecisionNext, { exclude: string[] }>({
      query: ({ exclude }) => ({
        url: P.DECISION_CARD_NEXT,
        method: HttpMethod.GET,
        params: exclude.length ? { exclude: exclude.join(",") } : undefined,
      }),
      providesTags: all,
    }),
    getHubDecisionCount: builder.query<{ count: number }, void>({
      query: () => ({ url: P.DECISION_CARD_COUNT, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubDecisionHistory: builder.query<HubDecidedCard[], void>({
      query: () => ({ url: P.DECISION_CARD_HISTORY, method: HttpMethod.GET }),
      providesTags: all,
    }),
    answerHubDecisionCard: builder.mutation<HubDecisionCard, { id: string } & HubDecisionAnswer>({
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
