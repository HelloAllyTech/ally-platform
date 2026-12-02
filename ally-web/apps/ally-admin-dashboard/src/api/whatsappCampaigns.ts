import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** WA-C: a campaign's one status set. */
export type CampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "done" | "cancelled";
export type CampaignPauseReason = "failures" | "quality" | "owner";

/** What fills one `{{n}}` of a campaign's template: the same words for everyone, or a fact. */
export type CampaignVariable =
  | { text: string }
  | { source: "person_name" | "assistant_name" | "organisation_name" };

export interface CampaignAudience {
  tags?: string[];
  listEntries?: { collectionKey: string; statuses?: string[]; startsOn?: string };
  lastChatWithinDays?: number;
  /** A re-send: the people the earlier campaign reached who haven't read it. */
  notReadFrom?: string;
}

export interface CampaignPreview {
  audience: number;
  willSend: number;
  waitForQuietHours: number;
  quietUntil: string | null;
  skipped: Record<string, number>;
  category: "MARKETING" | "UTILITY" | null;
  templateProblem: "not_chosen" | "not_approved" | "not_marketing" | null;
  costUsdMicros: number;
  costInr: number | null;
  inrPerUsd: number | null;
  credits: { available: boolean; remainingUsd: number | null };
  overDailyLimit: number;
  at: string;
}

export interface Campaign {
  id: string;
  name: string;
  status: CampaignStatus;
  audience: CampaignAudience;
  template: { name: string; language: string; id: string | null } | null;
  variables: Record<string, CampaignVariable>;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  pausedAt: string | null;
  pausedReason: CampaignPauseReason | null;
  preview: CampaignPreview | null;
  parentCampaignId: string | null;
  draftedFrom: string | null;
  createdAt: string;
}

export interface CampaignResults {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  optedOut: number;
  failed: number;
  waiting: number;
  skipped: Record<string, number>;
  failedReasons: { reason: string; count: number }[];
  costUsdMicros: number;
}

export interface CampaignRecipient {
  contactId: string;
  name: string | null;
  last4: string | null;
  state: "queued" | "sent" | "delivered" | "read" | "failed" | "skipped";
  skipReason: string | null;
  failedReason: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  repliedAt: string | null;
  optedOutAt: string | null;
}

export interface CampaignInput {
  name?: string;
  audience?: CampaignAudience;
  template?: { name: string; language: string; id?: string | null } | null;
  variables?: Record<string, CampaignVariable>;
}

export interface CampaignTestTarget {
  last4: string | null;
  countryCode: string | null;
  hasNumber: boolean;
  /** The assistant's time zone, which a scheduled time is in. */
  timeZone: string;
}

/** What a send through the engine came to (WA-B's SendResult). */
export interface CampaignSendResult {
  status: "sent" | "queued" | "skipped" | "failed";
  reason?: string;
  deferredFor?: "quiet_hours" | "daily_limit";
}

const base = (id: string) => `/v1/chatbots/${id}/whatsapp/campaigns`;
const one = (id: string, campaignId: string) => `${base(id)}/${campaignId}`;
const tag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-campaigns` }];

type Ref = { id: string; campaignId: string };

/** WA-C: an assistant's WhatsApp campaigns. */
export const whatsappCampaignsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getCampaigns: builder.query<Campaign[], string>({
      query: id => ({ url: base(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => tag(id),
    }),
    getCampaign: builder.query<Campaign, Ref>({
      query: ({ id, campaignId }) => ({ url: one(id, campaignId), method: HttpMethod.GET }),
      providesTags: (_r, _e, { id }) => tag(id),
    }),
    getCampaignResults: builder.query<CampaignResults, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/results`,
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id }) => tag(id),
    }),
    getCampaignRecipients: builder.query<CampaignRecipient[], Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/recipients`,
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id }) => tag(id),
    }),
    getCampaignTestTarget: builder.query<CampaignTestTarget, string>({
      query: id => ({ url: `${base(id)}/test-number`, method: HttpMethod.GET }),
    }),
    createCampaign: builder.mutation<Campaign, { id: string } & CampaignInput>({
      query: ({ id, ...body }) => ({ url: base(id), method: HttpMethod.POST, body }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    describeCampaign: builder.mutation<
      { campaign: Campaign; suggestedBody: string | null },
      { id: string; description: string }
    >({
      query: ({ id, description }) => ({
        url: `${base(id)}/describe`,
        method: HttpMethod.POST,
        body: { description },
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    updateCampaign: builder.mutation<Campaign, Ref & CampaignInput>({
      query: ({ id, campaignId, ...body }) => ({
        url: one(id, campaignId),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    deleteCampaign: builder.mutation<void, Ref>({
      query: ({ id, campaignId }) => ({ url: one(id, campaignId), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    previewCampaign: builder.mutation<CampaignPreview, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/preview`,
        method: HttpMethod.POST,
      }),
    }),
    testCampaign: builder.mutation<CampaignSendResult, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/test`,
        method: HttpMethod.POST,
      }),
    }),
    sendCampaign: builder.mutation<Campaign, Ref & { scheduledLocal?: string }>({
      query: ({ id, campaignId, scheduledLocal }) => ({
        url: `${one(id, campaignId)}/send`,
        method: HttpMethod.POST,
        body: scheduledLocal ? { scheduledLocal } : {},
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    pauseCampaign: builder.mutation<Campaign, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/pause`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    resumeCampaign: builder.mutation<Campaign, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/resume`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    cancelCampaign: builder.mutation<Campaign, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/cancel`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    resendCampaign: builder.mutation<Campaign, Ref>({
      query: ({ id, campaignId }) => ({
        url: `${one(id, campaignId)}/resend`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
  }),
});

export const {
  useGetCampaignsQuery,
  useGetCampaignQuery,
  useGetCampaignResultsQuery,
  useGetCampaignRecipientsQuery,
  useGetCampaignTestTargetQuery,
  useCreateCampaignMutation,
  useDescribeCampaignMutation,
  useUpdateCampaignMutation,
  useDeleteCampaignMutation,
  usePreviewCampaignMutation,
  useTestCampaignMutation,
  useSendCampaignMutation,
  usePauseCampaignMutation,
  useResumeCampaignMutation,
  useCancelCampaignMutation,
  useResendCampaignMutation,
} = whatsappCampaignsApi;
