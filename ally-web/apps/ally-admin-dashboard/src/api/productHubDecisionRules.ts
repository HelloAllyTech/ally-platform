import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Settings › How things get decided (12-23): ally-be `product-hub/decision-rules`. One save writes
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
}

export interface DecisionLimits {
  evidenceMinSignals: number;
  evidenceMinPersonNotes: number;
  queueMax: number;
  candidateCards: boolean;
}

export interface DecisionVersion {
  version: number;
  isCurrent: boolean;
  savedAt: string;
  savedBy: { userId: number; name: string | null } | null;
}

export interface DecisionRules extends DecisionVersion {
  manual: DecisionCheck[];
  notes: DecisionCheck[];
  limits: DecisionLimits;
}

export interface DecisionRulesInput {
  baseVersion: number;
  manual: DecisionCheck[];
  notes: DecisionCheck[];
  limits: DecisionLimits;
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
