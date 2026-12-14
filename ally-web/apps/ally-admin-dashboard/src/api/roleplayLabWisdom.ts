import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab's private wisdom store (ally-be `src/roleplay-lab/wisdom`, behind the
 * `roleplay_lab` toggle): staff rate character lines real or not real and label counselor turns in
 * a run's saved conversation, and read the Wisdom view. Claude Code reads and writes the rest of
 * the store through the Lab's MCP.
 */

export type LineVerdict = "real" | "not_real";

export interface LineSituation {
  before: string | null;
  landed: string | null;
  stage: string | null;
  feelings: Record<string, number>;
  gateFeeling: string | null;
  behaviours: string[];
  turn: number;
}

export interface RoleplayLabRunRatings {
  ref: string;
  lines: {
    seq: number;
    real: number;
    notReal: number;
    reasons: Record<string, number>;
    golden: boolean;
    mine: { verdict: LineVerdict; reason: string | null; note: string } | null;
  }[];
  turns: {
    seq: number;
    labelled: number;
    staff: Record<string, number>;
    observer: string[];
    mine: { behaviours: string[]; note: string } | null;
  }[];
}

export interface AgreementRow {
  both: number;
  staffOnly: number;
  otherOnly: number;
  neither: number;
  turns: number;
  agreement: number | null;
  kappa: number | null;
  precision: number | null;
  recall: number | null;
  tooFew: boolean;
}

export interface WisdomLesson {
  ref: string;
  target: string;
  status: string;
  title: string;
  fields: Record<string, string>;
  confidence: number | null;
  recheck: string | null;
  evidence: { for: number; against: number };
  updatedAt: string | null;
}

export interface WisdomExperiment {
  ref: string;
  kind: "variant" | "benchmark";
  subject: string;
  revision: string | null;
  sides: Record<string, string>;
  verdict: string;
  runs: number;
  costUsd: number | null;
  at: string | null;
  results?: Record<string, unknown>;
}

export interface JudgeCalibration {
  version: string;
  status: "calibrated" | "uncalibrated";
  lines: number;
  needed: number;
  agreement: number | null;
  kappa: number | null;
  catchesNotReal: number | null;
}

export interface RoleplayLabWisdom {
  lessons: WisdomLesson[];
  revisions: number;
  variants: WisdomExperiment[];
  benchmarks: WisdomExperiment[];
  briefs: number;
  failures: {
    window: { sinceDays: number; failures: number };
    kinds: Record<
      string,
      { total: number; roleplays: Record<string, number>; sources: Record<string, number> }
    >;
    sharedCaseProposals: {
      ingredient: string;
      kind: string;
      failures: number;
      roleplays: string[];
      suggestedId: string;
    }[];
  };
  goldSet: { turns: number; behaviours: Record<string, AgreementRow> };
  calibration: {
    staffRatedLines: number;
    judges: Record<string, JudgeCalibration>;
  };
  counts: { ratings: number; labels: number };
  goldenLines: {
    run: string;
    seq: number;
    roleplay: string | null;
    version: string;
    text: string;
    real: number;
    situation: LineSituation | null;
  }[];
  failureKinds: Record<string, string>;
}

const runPath = (ref: string, rest: string) => `${ApiEndpoints.ROLEPLAY_LAB.RUN(ref)}/${rest}`;

export const roleplayLabWisdomApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabRunRatings: builder.query<RoleplayLabRunRatings, string>({
      query: ref => ({ url: runPath(ref, "ratings"), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
    rateRoleplayLabLine: builder.mutation<
      RoleplayLabRunRatings,
      { ref: string; seq: number; verdict: LineVerdict; reason?: string; note?: string }
    >({
      query: ({ ref, seq, ...body }) => ({
        url: runPath(ref, `lines/${seq}/rating`),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
    labelRoleplayLabTurn: builder.mutation<
      RoleplayLabRunRatings,
      { ref: string; seq: number; behaviours: string[]; note?: string }
    >({
      query: ({ ref, seq, ...body }) => ({
        url: runPath(ref, `turns/${seq}/labels`),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
    getRoleplayLabWisdom: builder.query<RoleplayLabWisdom, void>({
      query: () => ({ url: "/v1/roleplay-lab/wisdom", method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
  }),
});

export const {
  useGetRoleplayLabRunRatingsQuery,
  useRateRoleplayLabLineMutation,
  useLabelRoleplayLabTurnMutation,
  useGetRoleplayLabWisdomQuery,
} = roleplayLabWisdomApi;
