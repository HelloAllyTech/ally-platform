import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** WA-G: the guided WhatsApp setup's routes, steps and states (ally-be `setup-steps.ts`). */
export type SetupRoute = "gupshup" | "meta_own_app" | "ask_ally";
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

const base = (id: string) => `/v1/chatbots/${id}/whatsapp/setup`;
const tag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-setup` }];

/** WA-G: an assistant's WhatsApp setup, and Ally admins' list of every setup. */
export const whatsappSetupApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getWaSetup: builder.query<{ setup: WaSetup | null; gupshupAvailable: boolean }, string>({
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
  useGetWaSetupsAdminQuery,
  useLazyGetGupshupWalletQuery,
} = whatsappSetupApi;
