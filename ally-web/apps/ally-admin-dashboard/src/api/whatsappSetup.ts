import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * WA-G: the guided WhatsApp setup's routes, steps and states (ally-be `setup-steps.ts`). WA-G2:
 * "gupshup_own", a number already working through the organisation's own Gupshup account.
 */
export type SetupRoute = "gupshup" | "gupshup_own" | "meta_own_app" | "ask_ally";
export type SetupStep =
  | "business"
  | "number"
  | "display_name"
  | "assistant"
  | "templates"
  | "payment";
export type StepState = "done" | "waiting" | "needs_you" | "not_yet";
export type SetupStatus = "started" | "waiting" | "connected" | "cancelled";

export interface StepStatus {
  state: StepState;
  reason?: string;
  detail?: string;
  at: string;
}

export interface WaSetup {
  id: string;
  chatbotId: string;
  /** Empty until "How would you like to connect?" is answered. */
  route: SetupRoute | null;
  status: SetupStatus;
  /** The screen the person was on, for resuming. */
  screen: string | null;
  answers: Record<string, unknown>;
  steps: Record<SetupStep, StepStatus>;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  businessNumberId: string | null;
  /** WA-G2: where an own-Gupshup setup is, for resuming. Never the key, app id or URL. */
  gupshupOwn?: {
    checked: boolean;
    auth: GupshupOwnAuthKind | null;
    secretExpiresAt: string | null;
    subscribeMode: "api" | "manual" | null;
    business: string | null;
  } | null;
  startedAt: string;
  updatedAt: string;
}

export interface WaSetupAdmin extends WaSetup {
  chatbotName: string | null;
  waitingOn: { step: SetupStep; state: StepState; reason: string | null; since: string } | null;
  askAlly: { number: string; callTime: string; note: string; sentAt: string } | null;
  lastError: string | null;
}

export interface OwnAppDetails {
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  appSecret: string;
}

/** WA-G2: what the owner gave Ally for their own Gupshup account. */
export type GupshupOwnAuthKind = "customer_secret" | "api_key";

/** WA-G2: "Check with Gupshup". The value is write-only: never returned, logged or stored here. */
export interface GupshupOwnCredential {
  kind: GupshupOwnAuthKind;
  value: string;
  /** A Customer Secret's expiry date, YYYY-MM-DD. */
  expiresOn?: string;
}

/** WA-G2: what Gupshup says the app is. */
export interface GupshupOwnFound {
  number: string | null;
  name: string | null;
  business: string | null;
}

/** WA-G2: another webhook on the client's app, by host only. */
export interface GupshupOwnWebhook {
  id: string;
  place: string;
}

const base = (id: string) => `/v1/chatbots/${id}/whatsapp/setup`;
const tag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-setup` }];

/** WA-G: an assistant's WhatsApp setup, and Ally admins' list of every setup. */
export const whatsappSetupApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getWaSetup: builder.query<
      { setup: WaSetup | null; gupshupAvailable: boolean; gupshupOwnAvailable?: boolean },
      string
    >({
      query: id => ({ url: base(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => tag(id),
    }),
    startWaSetup: builder.mutation<
      WaSetup,
      { id: string; route?: SetupRoute; answers?: Record<string, unknown> }
    >({
      query: ({ id, ...body }) => ({ url: base(id), method: HttpMethod.POST, body }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    saveWaSetupProgress: builder.mutation<
      WaSetup,
      { id: string; screen?: string; answers?: Record<string, unknown> }
    >({
      query: ({ id, ...body }) => ({
        url: `${base(id)}/progress`,
        method: HttpMethod.PATCH,
        body,
      }),
    }),
    openGupshupSignup: builder.mutation<{ link: string }, { id: string; lang?: string }>({
      query: ({ id, ...body }) => ({
        url: `${base(id)}/gupshup/connect-link`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    connectWaOwnApp: builder.mutation<
      { setup: WaSetup; callbackUrl: string | null; verifyToken: string | null },
      { id: string } & OwnAppDetails
    >({
      query: ({ id, ...body }) => ({ url: `${base(id)}/own-app`, method: HttpMethod.POST, body }),
      invalidatesTags: (r, _e, { id }) => (r ? [...tag(id), TAG_TYPES.WHATSAPP_BOT_NUMBERS] : []),
    }),
    checkGupshupOwn: builder.mutation<
      { setup: WaSetup; found: GupshupOwnFound },
      { id: string; appId: string } & GupshupOwnCredential
    >({
      query: ({ id, ...body }) => ({
        url: `${base(id)}/gupshup-own/check`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    getGupshupOwnWebhooks: builder.query<{ others: GupshupOwnWebhook[] | null }, string>({
      query: id => ({ url: `${base(id)}/gupshup-own/webhooks`, method: HttpMethod.GET }),
      keepUnusedDataFor: 0,
    }),
    removeGupshupOwnWebhook: builder.mutation<
      { others: GupshupOwnWebhook[] | null },
      { id: string; subscriptionId: string; confirm: true }
    >({
      query: ({ id, ...body }) => ({
        url: `${base(id)}/gupshup-own/webhooks/remove`,
        method: HttpMethod.POST,
        body,
      }),
    }),
    connectGupshupOwn: builder.mutation<
      { setup: WaSetup; mode: "api" | "manual"; callbackUrl: string | null },
      { id: string; otherSystemOff: true }
    >({
      query: ({ id, ...body }) => ({
        url: `${base(id)}/gupshup-own/connect`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    replaceGupshupKey: builder.mutation<unknown, { numberId: string } & GupshupOwnCredential>({
      query: ({ numberId, ...body }) => ({
        url: `/v1/whatsapp/numbers/${numberId}/gupshup-key`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.WHATSAPP_BOT_NUMBERS],
    }),
    askAllyWaSetup: builder.mutation<
      WaSetup,
      { id: string; number: string; callTime: string; note?: string }
    >({
      query: ({ id, ...body }) => ({ url: `${base(id)}/ask-ally`, method: HttpMethod.POST, body }),
      invalidatesTags: (r, _e, { id }) => (r ? tag(id) : []),
    }),
    cancelWaSetup: builder.mutation<void, string>({
      query: id => ({ url: base(id), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, _e, id) => tag(id),
    }),
    getWaSetupsAdmin: builder.query<WaSetupAdmin[], void>({
      query: () => ({ url: "/v1/whatsapp/setups", method: HttpMethod.GET }),
    }),
    getGupshupWallet: builder.query<
      { wallet: { currency: string; balance: number } | null },
      string
    >({
      query: numberId => ({
        url: `/v1/whatsapp/setups/wallet/${numberId}`,
        method: HttpMethod.GET,
      }),
    }),
  }),
});

export const {
  useGetWaSetupQuery,
  useStartWaSetupMutation,
  useSaveWaSetupProgressMutation,
  useOpenGupshupSignupMutation,
  useConnectWaOwnAppMutation,
  useAskAllyWaSetupMutation,
  useCancelWaSetupMutation,
  useCheckGupshupOwnMutation,
  useGetGupshupOwnWebhooksQuery,
  useRemoveGupshupOwnWebhookMutation,
  useConnectGupshupOwnMutation,
  useReplaceGupshupKeyMutation,
  useGetWaSetupsAdminQuery,
  useLazyGetGupshupWalletQuery,
} = whatsappSetupApi;
