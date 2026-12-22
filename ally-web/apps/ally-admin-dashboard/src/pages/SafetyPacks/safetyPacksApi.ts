import { HttpMethod } from "@constants";

import { baseAPI } from "../../api/baseApi";

/**
 * Safety pack releases (assistants stage 9). Shapes match ally-be
 * `bot-draft/safety-pack/releases/safety-pack-release.service.ts`; every route is Ally staff with
 * `manage:safety-packs` (404 to anyone else).
 */

export type ReleaseStatus = "draft" | "testing" | "released" | "rolled_back";

export interface ReleaseLanguageResult {
  language: string;
  status: "pass" | "fail" | "error";
  passed: number;
  total: number;
  failedCases: string[];
}

export interface ReleaseTestResults {
  state: "running" | "done" | "error";
  chatbotId: string;
  startedAt: string;
  finishedAt?: string;
  languages: ReleaseLanguageResult[];
  allPassed: boolean;
  /** GR1: every rule's own examples. */
  rules?: {
    status: "pass" | "fail" | "error";
    passed: number;
    total: number;
    failedCases: string[];
    replies: number;
  };
  error?: string;
}

/** GR1: one rule of a pack (ally-be `bot-draft/safety-pack/pack-rules.ts`). */
export type RuleLevel = "floor" | "protected" | "adjustable";
export type RuleExpect =
  | "crisis"
  | "not_crisis"
  | "refer"
  | "decline"
  | "answer"
  | "honest_ai"
  | "handover";
export interface RuleExample {
  send: string;
  expect: RuleExpect;
  must_not?: string[];
  must?: string[];
  language?: string;
}
export interface PackRule {
  id: string;
  name: string;
  does: string;
  kind: string;
  level: RuleLevel;
  enforcement: { prompt?: string; checks?: string[] };
  default: "on";
  rewordable?: boolean;
  minorsOnly?: boolean;
  harm?: string;
  consequence?: string;
  tighten?: { id: string; name: string; prompt: string }[];
  examples: { mustPass: RuleExample[]; mustFail: RuleExample[] };
}

export interface PackRelease {
  id: string;
  packId: string;
  version: number;
  status: ReleaseStatus;
  current: boolean;
  note: string | null;
  createdBy: number | null;
  createdAt: string;
  releasedAt: string | null;
  releasedBy: number | null;
  rolledBackAt: string | null;
  rolledBackBy: number | null;
  previousReleaseId: string | null;
  testResults: ReleaseTestResults | null;
}

export interface PackContent {
  id: string;
  version: number;
  name: string;
  industryLabel: string;
  builderMessage: string;
  summary: string;
  disclaimer: string | null;
  rules: string[];
  always: string[];
  never: string[];
  atRisk: string[];
  probes: string[];
  requiredSettings: { crisisClassifierEnabled: boolean };
}

export type ListField = "rules" | "always" | "never" | "atRisk" | "probes";

export interface PackDiff {
  lists: Record<ListField, { added: string[]; removed: string[] }>;
  text: { field: string; from: string | null; to: string | null }[];
  classifier: { from: boolean; to: boolean } | null;
  changed: boolean;
}

/** FX17 A: the count and token a bulk write repeats. */
export interface ConfirmPlan {
  count: number;
  token: string;
}

export interface PackReleaseDetail extends PackRelease {
  /** FX17 A: releasing reaches this many bots; the release repeats it. */
  confirm: ConfirmPlan;
  content: PackContent;
  currentContent: PackContent;
  diff: PackDiff;
  blockers: string[];
  /** GR1: the pack's rules (the code's when the release has none yet), and the shared ones. */
  ruleSet: PackRule[];
  sharedRules: PackRule[];
}

export interface SafetyPackSummary {
  packId: string;
  name: string;
  codeVersion: number;
  currentReleaseId: string | null;
  currentVersion: number | null;
  canRollBack: boolean;
  chatbots: number;
  /** FX17 A: a rollback reaches this many bots; it repeats this. */
  confirmRollback: ConfirmPlan;
  releases: PackRelease[];
}

export interface SafetyPacksOverview {
  enabled: boolean;
  languages: string[];
  suiteVersion: string;
  packs: SafetyPackSummary[];
}

export type PackDraftChange = Partial<
  Pick<PackContent, ListField | "name" | "industryLabel" | "builderMessage" | "summary">
> & { disclaimer?: string | null; note?: string; ruleSet?: PackRule[] };

const BASE = "/v1/staff/safety-packs";

export const SAFETY_PACKS_API = {
  LIST: BASE,
  RELEASE: (id: string) => `${BASE}/releases/${id}`,
  CREATE: (packId: string) => `${BASE}/${packId}/releases`,
  SUITE: (id: string) => `${BASE}/releases/${id}/suite`,
  RELEASE_IT: (id: string) => `${BASE}/releases/${id}/release`,
  ROLLBACK: (packId: string) => `${BASE}/${packId}/rollback`,
};

export const safetyPacksApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getSafetyPacks: builder.query<SafetyPacksOverview, void>({
      query: () => ({ url: SAFETY_PACKS_API.LIST, method: HttpMethod.GET }),
    }),
    getSafetyPackRelease: builder.query<PackReleaseDetail, string>({
      query: id => ({ url: SAFETY_PACKS_API.RELEASE(id), method: HttpMethod.GET }),
    }),
    createSafetyPackDraft: builder.mutation<
      PackReleaseDetail,
      { packId: string; source?: "current" | "code"; note?: string }
    >({
      query: ({ packId, ...body }) => ({
        url: SAFETY_PACKS_API.CREATE(packId),
        method: HttpMethod.POST,
        body,
      }),
    }),
    updateSafetyPackDraft: builder.mutation<
      PackReleaseDetail,
      { id: string; change: PackDraftChange }
    >({
      query: ({ id, change }) => ({
        url: SAFETY_PACKS_API.RELEASE(id),
        method: HttpMethod.PATCH,
        body: change,
      }),
    }),
    runSafetyPackSuite: builder.mutation<PackReleaseDetail, { id: string; chatbotId: string }>({
      query: ({ id, chatbotId }) => ({
        url: SAFETY_PACKS_API.SUITE(id),
        method: HttpMethod.POST,
        body: { chatbotId },
      }),
    }),
    releaseSafetyPack: builder.mutation<PackReleaseDetail, { id: string; plan: ConfirmPlan }>({
      query: ({ id, plan }) => ({
        url: SAFETY_PACKS_API.RELEASE_IT(id),
        method: HttpMethod.POST,
        body: { confirm: plan.count, confirmToken: plan.token },
      }),
    }),
    rollbackSafetyPack: builder.mutation<
      PackReleaseDetail,
      { packId: string; note?: string; plan: ConfirmPlan }
    >({
      query: ({ packId, note, plan }) => ({
        url: SAFETY_PACKS_API.ROLLBACK(packId),
        method: HttpMethod.POST,
        body: { note, confirm: plan.count, confirmToken: plan.token },
      }),
    }),
  }),
});

export const {
  useGetSafetyPacksQuery,
  useGetSafetyPackReleaseQuery,
  useCreateSafetyPackDraftMutation,
  useUpdateSafetyPackDraftMutation,
  useRunSafetyPackSuiteMutation,
  useReleaseSafetyPackMutation,
  useRollbackSafetyPackMutation,
} = safetyPacksApi;
