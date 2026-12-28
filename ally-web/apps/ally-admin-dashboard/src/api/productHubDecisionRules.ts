import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Settings › Opportunities (12-25): ally-be `product-hub/decision-rules`. One save writes
 * the whole page as a new version; an idea already being interviewed keeps the one it started with.
 */
export interface DecisionCheck {
  /** Absent on a check that isn't saved yet. */
  key?: string;
  label: string;
  check: string;
  /** Manual checks only. */
  who?: "person" | "agent";
  required: boolean;
  /** 12-25: who answers this check only; at most one of the two. */
  askRoleId?: string | null;
  askUserId?: number | null;
  /** The topic it belongs to (`DecisionRules.topics`). Read only. */
  topic?: string;
}

/** The Hub's words, always these five, in the order the page shows them. */
export const HUB_WORDS = ["note", "theme", "idea", "opportunity", "bug"] as const;
export type HubWord = (typeof HUB_WORDS)[number];

export interface HubExample {
  text: string;
  good: boolean;
  why: string;
}

/** What the words mean and what makes an opportunity good: every Hub agent is given this. */
export interface HubDefinitions {
  words: Record<HubWord, { is: string; isNot: string }>;
  /** Most important first. */
  good: string[];
  tooBig: string;
  tooSmall: string;
  examples: HubExample[];
}

export interface DecisionVersion {
  version: number;
  isCurrent: boolean;
  savedAt: string;
  savedBy: { userId: number; name: string | null } | null;
}

export interface DecisionRules extends DecisionVersion {
  manual: DecisionCheck[];
  /** The checks on the agent's own opportunities. */
  notes: DecisionCheck[];
  /** Null on a version from before definitions. */
  definitions?: HubDefinitions | null;
  /** The version in use only: how many questions each opportunity may ask. */
  questions?: { min: number; max: number };
  /** The roles a check can ask. */
  roles?: { id: string; name: string; people: number }[];
  /** Each topic and who answers questions about it, as set in People. */
  topics?: { id: string; name: string; answers: string[] }[];
  /** The topic of a check that isn't saved yet. */
  newTopic?: string | null;
}

export interface DecisionRulesInput {
  baseVersion: number;
  manual: DecisionCheck[];
  notes: DecisionCheck[];
  questions?: { min: number; max: number };
  definitions?: HubDefinitions;
}

const settingsTag = [TAG_TYPES.PRODUCT_HUB_SETTINGS];

export const productHubDecisionRulesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getDecisionRules: builder.query<DecisionRules, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_DECISION_RULES,
        method: HttpMethod.GET,
      }),
      providesTags: settingsTag,
    }),
    getDecisionRulesVersions: builder.query<DecisionVersion[], void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_DECISION_RULES_VERSIONS,
        method: HttpMethod.GET,
      }),
      providesTags: settingsTag,
    }),
    getDecisionRulesVersion: builder.query<DecisionRules, number>({
      query: version => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_DECISION_RULES_VERSION(version),
        method: HttpMethod.GET,
      }),
    }),
    /** 409 when `baseVersion` is no longer the one in use. */
    saveDecisionRules: builder.mutation<{ version: number; created: boolean }, DecisionRulesInput>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_DECISION_RULES,
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : [...settingsTag, TAG_TYPES.PRODUCT_HUB_IDEAS]),
    }),
  }),
});

export const {
  useGetDecisionRulesQuery,
  useGetDecisionRulesVersionsQuery,
  useLazyGetDecisionRulesVersionQuery,
  useSaveDecisionRulesMutation,
} = productHubDecisionRulesApi;
