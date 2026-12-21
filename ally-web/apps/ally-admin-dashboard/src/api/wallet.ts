import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * MESH2: spending limits, usage by kind of work, a bot's AI and costs, and the builder's own
 * OpenRouter key. Shapes match ally-be `billing/service/wallet.service.ts`,
 * `llm/router/own-key.service.ts` and `my-credits.controller.ts`. Amounts are micros (millionths
 * of a dollar); the screens format them. Every route is 404 while `MESH_WALLET_ENABLED` is off,
 * and the screens then draw nothing.
 */

export type UsageGroup =
  | "answering"
  | "safety"
  | "translation"
  | "building"
  | "knowledge"
  | "testing"
  | "whatsapp"
  | "voice_and_search";

export interface CapView {
  capMicros: number | null;
  usedMicros: number;
  periodStart: string | null;
  /** FX20 G1: the next reply would be refused (the limit check's own rule). */
  atLimit?: boolean;
}

export interface AccountLimits {
  month: CapView;
  quarter: CapView;
  timeZone: string;
}

export interface BotLimits {
  month: CapView;
  conversation: { capMicros: number | null; hintMicros: number };
  timeZone: string | null;
}

export interface UsageReport {
  from: string;
  to: string;
  totalMicros: number;
  ownKeyMicros: number;
  byGroup: Array<{ group: UsageGroup; micros: number }>;
  byBot: Array<{ chatbotId: string | null; name: string | null; micros: number }>;
  byDay: Array<{ day: string; micros: number }>;
  biggest: {
    chatbotId: string | null;
    name: string | null;
    group: UsageGroup;
    micros: number;
  } | null;
}

export type PrivacyLevel = "strict" | "standard" | "open";

export interface ModelChoiceView {
  mode: "standard" | "own";
  groups: Partial<Record<UsageGroup, string>>;
  /** MESH3-FX C: `parts` while each part's AI and cost block sets its model; read-only here. */
  setBy?: "groups" | "parts";
}

/** The creator's view of a bot's AI and costs card. */
export interface AiCostsFull {
  readOnly: false;
  limits: BotLimits;
  usage: {
    periodStart: string;
    totalMicros: number;
    byGroup: Array<{ group: UsageGroup; micros: number }>;
  };
  privacy: PrivacyLevel;
  packDefault: PrivacyLevel;
  safetyPack: string | null;
  modelChoice: ModelChoiceView;
  groups: Array<{ group: UsageGroup; jobs: string[] }>;
  models: string[];
  pricePerReplyMicros: Record<string, number | null>;
  /** MESH3-FX E: "about $x a reply", priced on the model that really answers (the server's). */
  replyEstimate?: { model: string; micros: number | null } | null;
}

/** Another owner's view: statuses, never amounts. */
export interface AiCostsStatus {
  readOnly: true;
  creatorName: string | null;
  askCreator: string;
  monthLimit: "enough" | "running_low" | "used_up" | null;
  privacy: PrivacyLevel;
  packDefault: PrivacyLevel;
  modelChoice: ModelChoiceView;
}

export type AiCosts = AiCostsFull | AiCostsStatus;

export interface AiSettingsInput {
  privacyLevel?: PrivacyLevel;
  acceptOpenWarning?: boolean;
  modelChoice?: { mode: "standard" | "own"; groups?: Partial<Record<UsageGroup, string | null>> };
}

export type FundingMode = "ally_credits" | "own_key";

export interface OwnKeyStatus {
  available: boolean;
  fundingMode: FundingMode;
  fundingChangedAt: string | null;
  key: {
    last4: string;
    setAt: string;
    testedAt: string | null;
    failingSince: string | null;
  } | null;
  allowlist: string[] | null;
  allyModels: string[];
}

export interface OwnKeyTest {
  ok: boolean;
  limit: number | null;
  usage: number | null;
  remaining: number | null;
  error?: string;
}

const C = () => ApiEndpoints.CREDITS;
const WALLET = { type: TAG_TYPES.CREDITS, id: "wallet" } as const;
const OWN_KEY = { type: TAG_TYPES.CREDITS, id: "own-key" } as const;
const aiCostsTag = (id: string) => ({ type: TAG_TYPES.CREDITS, id: `ai-costs:${id}` });

export const walletApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getAccountLimits: builder.query<AccountLimits, void>({
      query: () => ({ url: C().LIMITS, method: HttpMethod.GET }),
      providesTags: [WALLET],
    }),
    setAccountLimit: builder.mutation<
      AccountLimits,
      { period: "month" | "quarter"; usd: number | null; acceptBelowSpend?: boolean }
    >({
      query: body => ({ url: C().LIMITS, method: HttpMethod.PUT, body }),
      invalidatesTags: [WALLET],
    }),
    getUsage: builder.query<UsageReport, void>({
      query: () => ({ url: C().USAGE, method: HttpMethod.GET }),
      providesTags: [WALLET],
    }),
    getAiCosts: builder.query<AiCosts, string>({
      query: id => ({ url: C().AI_COSTS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [aiCostsTag(id)],
    }),
    setBotLimits: builder.mutation<
      BotLimits,
      {
        id: string;
        monthUsd?: number | null;
        conversationUsd?: number | null;
        acceptBelowSpend?: boolean;
      }
    >({
      query: ({ id, ...body }) => ({ url: C().BOT_LIMITS(id), method: HttpMethod.PUT, body }),
      invalidatesTags: (_r, _e, { id }) => [aiCostsTag(id), WALLET],
    }),
    setAiSettings: builder.mutation<unknown, { id: string } & AiSettingsInput>({
      query: ({ id, ...body }) => ({ url: C().AI_SETTINGS(id), method: HttpMethod.PUT, body }),
      invalidatesTags: (_r, _e, { id }) => [aiCostsTag(id)],
    }),
    getOwnKey: builder.query<OwnKeyStatus, void>({
      query: () => ({ url: C().OWN_KEY, method: HttpMethod.GET }),
      providesTags: [OWN_KEY],
    }),
    /** Tests the pasted key and saves it only if OpenRouter accepts it. The key is never returned. */
    saveOwnKey: builder.mutation<{ test: OwnKeyTest; status: OwnKeyStatus }, { apiKey: string }>({
      query: body => ({ url: C().OWN_KEY, method: HttpMethod.PUT, body }),
      invalidatesTags: [OWN_KEY],
    }),
    testOwnKey: builder.mutation<{ test: OwnKeyTest; status: OwnKeyStatus }, void>({
      query: () => ({ url: C().OWN_KEY_TEST, method: HttpMethod.POST }),
      invalidatesTags: [OWN_KEY],
    }),
    removeOwnKey: builder.mutation<OwnKeyStatus, void>({
      query: () => ({ url: C().OWN_KEY, method: HttpMethod.DELETE }),
      invalidatesTags: [OWN_KEY],
    }),
    setFunding: builder.mutation<OwnKeyStatus, { mode: FundingMode }>({
      query: body => ({ url: C().OWN_KEY_FUNDING, method: HttpMethod.PUT, body }),
      invalidatesTags: [OWN_KEY, WALLET],
    }),
    setOwnModels: builder.mutation<OwnKeyStatus, { models: string[] | null }>({
      query: body => ({ url: C().OWN_KEY_MODELS, method: HttpMethod.PUT, body }),
      invalidatesTags: [OWN_KEY],
    }),
  }),
});

export const {
  useGetAccountLimitsQuery,
  useSetAccountLimitMutation,
  useGetUsageQuery,
  useGetAiCostsQuery,
  useSetBotLimitsMutation,
  useSetAiSettingsMutation,
  useGetOwnKeyQuery,
  useSaveOwnKeyMutation,
  useTestOwnKeyMutation,
  useRemoveOwnKeyMutation,
  useSetFundingMutation,
  useSetOwnModelsMutation,
} = walletApi;
