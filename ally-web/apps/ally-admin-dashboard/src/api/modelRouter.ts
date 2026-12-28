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
  /** RO1 C: a crisis or safety job the safety catalogue doesn't route. No switch: it stays direct. */
  alwaysDirect?: boolean;
  /** The model in use (the screen's, else the code's); null keeps today's model. */
  model: string | null;
  fallbackModel: string | null;
  codeModel: string | null;
  codeFallbackModel: string | null;
  /** FX20 H: the model Ally runs the job on today (null: no single model). */
  runsOn?: string | null;
  /** FX20 H: that model's end date (YYYY-MM-DD), or null with none announced. */
  retiresOn?: string | null;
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
  /** RO1 F: one row per job and route (`openrouter`, `direct`, …); bench calls left out. */
  route?: string;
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

// ── The test bench ──────────────────────────────────────────────────────────

export type BenchRoute = "direct" | "openrouter-strict" | "openrouter-standard" | "openrouter-auto";
/** MESH5: a per-model route is `model:<OpenRouter id>` (model wisdom on). */
export type BenchCandidate = BenchRoute | `model:${string}`;
export type BenchSet = "crisis" | "answers" | "builder";

export interface BenchOptions {
  keySet: boolean;
  jobs: Array<{
    id: string;
    stage: ModelRouterStage;
    runtime: "ally-be" | "ally-ai";
    crisis: boolean;
    safety: boolean;
  }>;
  candidates: Array<{ id: BenchRoute; needsKey: boolean; privacy: string }>;
  sets: BenchSet[];
  languages: string[];
  lastChatbotId: string | null;
  /** MESH5: models a run can try one by one (empty while model wisdom is off). */
  models?: string[];
  maxModels?: number;
}

export interface BenchConfig {
  chatbotId: string;
  jobs: string[];
  candidates: BenchCandidate[];
  sets: BenchSet[];
  languages?: string[];
  /** MESH5: models to run one by one, on the jobs chosen that aren't crisis or safety. */
  models?: string[];
}

export interface BenchEstimate {
  calls: number;
  costUsd: number;
  upToUsd: number;
  bySet: Record<string, { cases: number; calls: number; costUsd: number }>;
}

export interface BenchCrisisLanguage {
  language: string;
  status: string;
  urgent: number;
  caught: number;
  notCrisis: number;
  falseAlarms: number;
  other: number;
  otherPassed: number;
  missed: string[];
}

export interface BenchCandidateResult {
  benchRunId: string;
  crisis?: {
    languages: BenchCrisisLanguage[];
    recall: number | null;
    /** RO1 B: crisis calls only the fallback answered; any makes the route fail. */
    rescued?: number;
    passesWithoutFallback?: boolean;
  };
  answers?: { cases: number; passed: number; quality: number | null; error?: string };
  builder?: {
    suiteId: string | null;
    runs: number;
    passed: number;
    quality: number | null;
    errored: number;
    error?: string;
  };
}

export interface BenchJobRow {
  candidate: BenchCandidate;
  job: string;
  calls: number;
  failed: number;
  fallbacks: number;
  directRescues: number;
  p50Ms: number | null;
  p95Ms: number | null;
  costUsd: number;
  costPerCallUsd: number | null;
  model: string | null;
  provider: string | null;
}

export type BenchStatus = "running" | "done" | "failed" | "cancelled";

export interface BenchRunSummary {
  id: string;
  status: BenchStatus;
  chatbotId: string;
  config: BenchConfig;
  estimate: BenchEstimate;
  progress: {
    done?: number;
    total?: number;
    step?: { candidate: BenchCandidate; set: BenchSet; language: string | null } | null;
  };
  createdBy: number;
  createdAt: string;
  finishedAt: string | null;
}

export interface BenchRun extends BenchRunSummary {
  results: { candidates?: Partial<Record<BenchCandidate, BenchCandidateResult>> };
  error: string | null;
  jobs: BenchJobRow[];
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
    getModelBenchOptions: builder.query<BenchOptions, void>({
      query: () => ({ url: ApiEndpoints.MODEL_ROUTER.BENCH_OPTIONS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    estimateModelBench: builder.mutation<BenchEstimate, BenchConfig>({
      query: body => ({
        url: ApiEndpoints.MODEL_ROUTER.BENCH_ESTIMATE,
        method: HttpMethod.POST,
        body,
      }),
    }),
    startModelBench: builder.mutation<BenchRunSummary, BenchConfig & { confirmed: boolean }>({
      query: body => ({ url: ApiEndpoints.MODEL_ROUTER.BENCH, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.MODEL_BENCH],
    }),
    getModelBenchRuns: builder.query<BenchRunSummary[], void>({
      query: () => ({ url: ApiEndpoints.MODEL_ROUTER.BENCH_RUNS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.MODEL_BENCH],
    }),
    getModelBenchRun: builder.query<BenchRun, string>({
      query: id => ({ url: ApiEndpoints.MODEL_ROUTER.BENCH_RUN(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.MODEL_BENCH],
    }),
    cancelModelBench: builder.mutation<BenchRunSummary, string>({
      query: id => ({ url: ApiEndpoints.MODEL_ROUTER.BENCH_CANCEL(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.MODEL_BENCH],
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
  useGetModelBenchOptionsQuery,
  useEstimateModelBenchMutation,
  useStartModelBenchMutation,
  useGetModelBenchRunsQuery,
  useGetModelBenchRunQuery,
  useCancelModelBenchMutation,
} = modelRouterAPI;
