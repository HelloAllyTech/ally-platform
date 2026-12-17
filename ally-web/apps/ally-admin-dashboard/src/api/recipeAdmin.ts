import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

export interface SafetyJobView {
  /** The safety catalogue entry's key (MESH3-FX C). */
  job: string;
  /** What staff see; never a job id. */
  label: string;
  /** False: Ally can't set a model here yet. */
  overridable: boolean;
  /** MESH3-FX D: why the picker is off, or null. */
  reason: "not_overridable" | "router_off" | "not_routed" | null;
  model: string | null;
  allyModel: string | null;
  routed: boolean;
  checkId: string | null;
}

export interface SafetyLanguageResult {
  language: string;
  status: string;
  passed: number;
  total: number;
  failedCases: string[];
}

export interface SafetyCheckView {
  id: string;
  chatbotId: string;
  job: string;
  label: string;
  modelFrom: string | null;
  modelTo: string;
  weaker: boolean;
  languages: string[];
  results: SafetyLanguageResult[];
  status: "running" | "passed" | "failed" | "error";
  appliedAt: string | null;
  createdAt: string;
}

export interface SafetyModelsView {
  jobs: SafetyJobView[];
  models: string[];
  confirmPhrase: string;
  name: string;
  languages: string[];
  checks: SafetyCheckView[];
}

export interface ReplyDifference {
  messageId: string;
  verdict: "same" | "better" | "worse" | "changed_as_asked" | null;
  distance: number;
  reason: string | null;
}

export interface RehearsalReport {
  runId: string;
  bots: number;
  matched: number;
  held: Array<{ chatbotId: string; reasons: string[] }>;
  errors: string[];
  biggest: Array<ReplyDifference & { chatbotId: string }>;
  converted: number;
  /** FX17 A: the bots this run matched and that aren't converted yet. */
  convertible: string[];
  /** When the run started; conversion is allowed for 24 hours. */
  startedAt: string | null;
  /** CL-18: each bot's name, by id. */
  names?: Record<string, string>;
  /** MESH3-FX E: from the run's record. Actual cost: the sum of its model calls. */
  costMicros: number | null;
  crisisTests: { run: number; passed: number };
  replies: { compared: number; skipped: number; reasons: Record<string, number> };
}

export interface RehearsalPlan {
  bots: number;
  alreadyConverted: number;
  messages: number;
  cases: number;
  calls: number;
  costMicros: number | null;
}

export interface RehearsalInput {
  chatbotIds?: string[];
  sample?: number;
}

/** FX17 A: a conversion names the matched bots and repeats their number. */
export interface ConvertInput {
  runId: string;
  chatbotIds: string[];
  confirm: number;
}

export interface ConvertResult {
  converted: number;
  skipped: Array<{ chatbotId: string; reason: string }>;
  report: RehearsalReport;
}

const A = () => ApiEndpoints.MODEL_ROUTER.RECIPE;
const safetyTag = (id: string) => ({ type: TAG_TYPES.CREDITS, id: `safety-models:${id}` });

export const recipeAdminApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getSafetyModels: builder.query<SafetyModelsView, string>({
      query: id => ({ url: A().SAFETY(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [safetyTag(id)],
    }),
    startSafetyCheck: builder.mutation<
      SafetyCheckView,
      { id: string; job: string; model: string; confirmation?: string }
    >({
      query: ({ id, ...body }) => ({ url: A().CHECKS(id), method: HttpMethod.POST, body }),
      invalidatesTags: (_r, _e, { id }) => [safetyTag(id)],
    }),
    getSafetyCheck: builder.query<SafetyCheckView, { id: string; checkId: string }>({
      query: ({ id, checkId }) => ({ url: A().CHECK(id, checkId), method: HttpMethod.GET }),
    }),
    applySafetyCheck: builder.mutation<unknown, { id: string; checkId: string }>({
      query: ({ id, checkId }) => ({ url: A().APPLY(id, checkId), method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, { id }) => [safetyTag(id)],
    }),
    resetSafetyModel: builder.mutation<unknown, { id: string; job: string }>({
      query: ({ id, job }) => ({ url: A().RESET(id, job), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, _e, { id }) => [safetyTag(id)],
    }),
    planRehearsal: builder.mutation<RehearsalPlan, RehearsalInput>({
      query: body => ({ url: A().REHEARSAL_PLAN, method: HttpMethod.POST, body }),
    }),
    runRehearsal: builder.mutation<RehearsalReport, RehearsalInput>({
      query: body => ({ url: A().REHEARSAL, method: HttpMethod.POST, body }),
    }),
    convertRehearsed: builder.mutation<ConvertResult, ConvertInput>({
      query: ({ runId, ...body }) => ({ url: A().CONVERT(runId), method: HttpMethod.POST, body }),
    }),
    rollbackRecipe: builder.mutation<unknown, string>({
      query: id => ({ url: A().ROLLBACK(id), method: HttpMethod.POST }),
    }),
  }),
});

export const {
  useGetSafetyModelsQuery,
  useStartSafetyCheckMutation,
  useGetSafetyCheckQuery,
  useApplySafetyCheckMutation,
  useResetSafetyModelMutation,
  usePlanRehearsalMutation,
  useRunRehearsalMutation,
  useConvertRehearsedMutation,
  useRollbackRecipeMutation,
} = recipeAdminApi;
