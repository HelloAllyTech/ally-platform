import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * MESH1: Assistants admin → Models & routing. What the model router is doing for Assistants,
 * and the settings Ally staff change: the job map, the model list, which jobs go through
 * OpenRouter, the OpenRouter key (write-only) and the emergency switch.
 */

export interface ModelRouterKeyStatus {
  /** `screen`: set in this section. `env`: the server's setting. */
  source: "screen" | "env" | "none";
  /** Only ever the last 4 characters: the key itself never leaves the server. */
  last4: string | null;
  setBy: number | null;
  setAt: string | null;
  /** This environment has an encryption key, so a key can be saved here. */
  canStore: boolean;
}

export interface ModelRouterChanged {
  setBy: number | null;
  setAt: string | null;
}

export type ModelRouterStage = "building" | "answering" | "safety" | "after" | "testing";

export interface ModelRouterJob {
  /** The AI task registry row id. */
  id: string;
  stage: ModelRouterStage;
  runtime: "ally-be" | "ally-ai";
  kind: "completion" | "embedding" | "transcription";
  /** `direct`: always stays with its vendor (embeddings, voice notes). */
  path: "openrouter" | "direct";
  crisis: boolean;
  safety: boolean;
  /** False for crisis, safety and always-direct jobs: shown, never changed here. */
  editable: boolean;
  onOpenRouter: boolean;
  /** The model in use (the screen's, else the code's); null keeps today's model. */
  model: string | null;
  fallbackModel: string | null;
  codeModel: string | null;
  codeFallbackModel: string | null;
  changedBy: number | null;
  changedAt: string | null;
}

export interface ModelRouterOverview {
  status: {
    /** MODEL_ROUTER_ENABLED in this environment. */
    routerEnabled: boolean;
    key: ModelRouterKeyStatus;
    sendAllDirect: boolean;
    sendAllDirectChangedBy: number | null;
    sendAllDirectChangedAt: string | null;
    /** `env` until the job list is first saved here. */
    jobsSource: "screen" | "env";
    jobsChanged: ModelRouterChanged;
  };
  jobs: ModelRouterJob[];
  models: {
    list: string[];
    /** `code` until the list is first saved here. */
    source: "screen" | "code";
    changed: ModelRouterChanged;
    codeList: string[];
    /** Past their date: never sent. */
    expired: string[];
    /** No zero-retention provider: never sent for a Strict bot. */
    noStrictProvider: string[];
  };
}

export interface ModelRouterLiveJob {
  job: string;
  calls: number;
  failed: number;
  fallbacks: number;
  viaOpenRouter: number;
  directRescues: number;
  p50Ms: number | null;
  p95Ms: number | null;
  costUsd: number;
  topModel: string | null;
  topProvider: string | null;
  lastCall: string | null;
}

export interface ModelRouterLive {
  window: string;
  jobs: ModelRouterLiveJob[];
  errors: Array<{ job: string; errorCode: string | null; calls: number; lastSeen: string }>;
}

export interface ModelRouterKeyTest {
  ok: boolean;
  limit: number | null;
  usage: number | null;
  remaining: number | null;
  error?: string;
}

export const modelRouterAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getModelRouterOverview: builder.query<ModelRouterOverview, void>({
      query: () => ({ url: ApiEndpoints.MODEL_ROUTER.OVERVIEW, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    getModelRouterLive: builder.query<ModelRouterLive, string>({
      query: window => ({
        url: ApiEndpoints.MODEL_ROUTER.LIVE,
        method: HttpMethod.GET,
        params: { window },
      }),
    }),
    setModelRouterJobModels: builder.mutation<
      unknown,
      { id: string; model: string | null; fallbackModel: string | null }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.MODEL_ROUTER.JOB_MODELS(id),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    resetModelRouterJob: builder.mutation<unknown, string>({
      query: id => ({ url: ApiEndpoints.MODEL_ROUTER.JOB_MODELS(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    setModelRouterJobRoute: builder.mutation<
      { jobsOn: string[] },
      { id: string; onOpenRouter: boolean }
    >({
      query: ({ id, onOpenRouter }) => ({
        url: ApiEndpoints.MODEL_ROUTER.JOB_ROUTE(id),
        method: HttpMethod.PUT,
        body: { onOpenRouter },
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    setModelRouterAllowlist: builder.mutation<{ list: string[] }, string[]>({
      query: models => ({
        url: ApiEndpoints.MODEL_ROUTER.MODELS,
        method: HttpMethod.PUT,
        body: { models },
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    setModelRouterKey: builder.mutation<ModelRouterKeyStatus, string>({
      query: apiKey => ({
        url: ApiEndpoints.MODEL_ROUTER.KEY,
        method: HttpMethod.PUT,
        body: { apiKey },
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    removeModelRouterKey: builder.mutation<ModelRouterKeyStatus, void>({
      query: () => ({ url: ApiEndpoints.MODEL_ROUTER.KEY, method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    testModelRouterKey: builder.mutation<ModelRouterKeyTest, void>({
      query: () => ({ url: ApiEndpoints.MODEL_ROUTER.KEY_TEST, method: HttpMethod.POST }),
    }),
    setModelRouterEmergency: builder.mutation<
      { sendAllDirect: boolean; sendAllDirectChangedAt: string | null },
      boolean
    >({
      query: sendAllDirect => ({
        url: ApiEndpoints.MODEL_ROUTER.EMERGENCY,
        method: HttpMethod.PATCH,
        body: { sendAllDirect },
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
  }),
});

export const {
  useGetModelRouterOverviewQuery,
  useGetModelRouterLiveQuery,
  useSetModelRouterJobModelsMutation,
  useResetModelRouterJobMutation,
  useSetModelRouterJobRouteMutation,
  useSetModelRouterAllowlistMutation,
  useSetModelRouterKeyMutation,
  useRemoveModelRouterKeyMutation,
  useTestModelRouterKeyMutation,
  useSetModelRouterEmergencyMutation,
} = modelRouterAPI;
