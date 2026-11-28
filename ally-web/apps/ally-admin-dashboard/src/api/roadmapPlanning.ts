import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { BuilderBriefResponse } from "../types/builder";
import type { RoadmapItemDetail } from "../types/roadmapV2";
import type { RoadmapReadiness } from "../types/roadmapV2Flow";

/** One thing standing between a plan and Close plan (ally-be plan-close-readiness.util). */
export interface RoadmapCloseBlocker {
  kind: "prd" | "design" | "answers" | string;
  text: string;
}

/** The one definition of "ready to close", as the dialog reads it. */
export interface RoadmapCloseReadiness {
  ready: boolean;
  prdEmpty: boolean;
  blockers: RoadmapCloseBlocker[];
  /** US-02: the same readiness object the plan panel reads. Older servers omit it. */
  readiness?: RoadmapPlanReadiness;
}

/** One specialist-review finding (ally-be plan-panel.util). */
export interface RoadmapPlanFinding {
  id: string;
  severity: "low" | "medium" | "high";
  title: string;
  detail: string;
  mitigation: string | null;
  resolution: { kind: "fixed" | "dismissed"; reason: string; by: number; at: string } | null;
}

/** One specialist review as the plan panel shows it. */
export interface RoadmapPlanCheck {
  kind: string;
  label: string;
  status: "running" | "findings" | "resolved" | "failed";
  mode: "shadow" | "live";
  blocking: boolean;
  error: string | null;
  ranAt: string | null;
  openFindings: number;
  findings: RoadmapPlanFinding[];
}

/** The success measure's six parts. */
export interface RoadmapSuccessMeasure {
  metric: string;
  baseline: string | null;
  target: string;
  guardrails: string[];
  method: { kind: "analytics_question" | "manual"; spec: string };
  reviewAfterDays: number[];
}

/** One readiness row: what is missing, who clears it and where. */
export interface RoadmapPlanReadinessItem {
  id: "prd" | "measure" | "checks" | "design" | "answers";
  label: string;
  met: boolean;
  who: "agent" | "planner" | "owner";
  where: "conversation" | "measure" | "checks" | "design" | "answers";
  /** What to do and where, when not met (US-02). Older servers omit it. */
  fix?: string | null;
}

/**
 * The plan's one readiness answer (US-02): the shared readiness shape with subject 'plan'. Older
 * servers send only items, summary and ready.
 */
export type RoadmapPlanReadiness = Pick<RoadmapReadiness, "ready" | "summary"> &
  Partial<Pick<RoadmapReadiness, "subject" | "metCount" | "total" | "blocker">> & {
    items: RoadmapPlanReadinessItem[];
  };

/** GET items/:code/plan-state. */
export interface RoadmapPlanState {
  checks: RoadmapPlanCheck[];
  checksRunning: boolean;
  successMeasure: RoadmapSuccessMeasure | null;
  measureFrozen: boolean;
  agentWorking: boolean;
  spend: { spentUsd: number; ceilingUsd: number; reviewersUsd: number; exceeded: boolean } | null;
  readiness: RoadmapPlanReadiness | null;
  can: {
    resolveFindings: boolean;
    runChecks: boolean;
    editMeasure: boolean;
    raiseCeiling: boolean;
  };
}

const T = TAG_TYPES.ROADMAP_V2_ITEMS;
const itemTag = (code: string) => ({ type: T, id: code.toUpperCase() });
const listTag = { type: T, id: "LIST" } as const;
const readinessTag = (code: string) => ({ type: T, id: `CLOSE_READINESS:${code.toUpperCase()}` });
const planStateTag = (code: string) => ({ type: T, id: `PLAN_STATE:${code.toUpperCase()}` });

/**
 * Planning from the idea page (audit 2026-11-19, recs 1 and 2): the planner's message to the plan
 * agent, what the plan still needs before it closes, Close plan with a reason, and the specialist
 * reviews. Its own slice so the idea flow's api file stays as it was.
 */
export const roadmapPlanningAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoadmapCloseReadiness: builder.query<RoadmapCloseReadiness, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.CLOSE_READINESS(code),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, code) => [readinessTag(code)],
      keepUnusedDataFor: 0,
    }),

    /** Close plan; `reason` is required by the server only while something is still open. */
    closeRoadmapPlan: builder.mutation<RoadmapItemDetail, { code: string; reason?: string }>({
      query: ({ code, reason }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.CLOSE_PLAN(code),
        method: HttpMethod.POST,
        body: reason ? { reason } : {},
      }),
      invalidatesTags: (_r, _e, { code }) => [itemTag(code), listTag, readinessTag(code)],
    }),

    /**
     * The planner's message; empty asks the agent for its opening situation brief. With
     * `briefResponse` it answers that brief line by line, and `text` is the summary shown.
     */
    sendRoadmapPlanMessage: builder.mutation<
      { started: true },
      { code: string; sessionId: string; text?: string; briefResponse?: BuilderBriefResponse }
    >({
      query: ({ code, text, briefResponse }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.PLAN_MESSAGE(code),
        method: HttpMethod.POST,
        body: {
          ...(text ? { text } : {}),
          ...(briefResponse ? { briefResponse } : {}),
        },
      }),
      invalidatesTags: (_r, _e, { sessionId }) => [
        { type: TAG_TYPES.BUILDER_SESSION, id: sessionId },
      ],
    }),

    /** The plan panel (US-22..25): checks, success measure, readiness, agent state and spend. */
    getRoadmapPlanState: builder.query<RoadmapPlanState, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.PLAN_STATE(code),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, code) => [planStateTag(code)],
    }),

    /** Run reviews in the background (US-25); poll the plan state for progress. */
    runRoadmapItemChecks: builder.mutation<
      { started: string[]; checks: RoadmapPlanCheck[] },
      { code: string; kind?: string }
    >({
      query: ({ code, kind }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.ITEM_CHECKS_RUN(code),
        method: HttpMethod.POST,
        ...(kind ? { params: { kind } } : {}),
      }),
      invalidatesTags: (_r, _e, { code }) => [planStateTag(code), readinessTag(code)],
    }),

    /** Fix or Dismiss one finding, always with a reason (US-22). */
    resolveRoadmapFinding: builder.mutation<
      { checks: RoadmapPlanCheck[] },
      {
        code: string;
        kind: string;
        findingId: string;
        resolution: "fixed" | "dismissed";
        reason: string;
      }
    >({
      query: ({ code, kind, findingId, resolution, reason }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.ITEM_FINDING(code, kind, findingId),
        method: HttpMethod.POST,
        body: { resolution, reason },
      }),
      invalidatesTags: (_r, _e, { code }) => [
        planStateTag(code),
        readinessTag(code),
        itemTag(code),
      ],
    }),

    /** The success measure's editor (US-23); a frozen measure changes only with a reason. */
    setRoadmapSuccessMeasure: builder.mutation<
      RoadmapPlanState,
      { code: string; measure: RoadmapSuccessMeasure; reason?: string }
    >({
      query: ({ code, measure, reason }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.SUCCESS_MEASURE(code),
        method: HttpMethod.PUT,
        body: { measure, ...(reason ? { reason } : {}) },
      }),
      invalidatesTags: (_r, _e, { code }) => [
        planStateTag(code),
        readinessTag(code),
        itemTag(code),
      ],
    }),

    /** Raise the idea's spend ceiling (US-24): an Owner any amount. */
    raiseRoadmapCeiling: builder.mutation<unknown, { code: string; ceilingUsd: number }>({
      query: ({ code, ceilingUsd }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.CEILING(code),
        method: HttpMethod.POST,
        body: { ceilingUsd },
      }),
      invalidatesTags: (_r, _e, { code }) => [planStateTag(code), itemTag(code)],
    }),

    /** An Owner takes over a plan interview someone else holds (US-27). */
    takeOverRoadmapPlanning: builder.mutation<RoadmapItemDetail, string>({
      query: code => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.TAKE_OVER_PLANNING(code),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, code) => [itemTag(code), listTag, planStateTag(code)],
    }),

    /** The specialist reviews the PRD's paths call for (the plan's existing checks route). */
    runRoadmapPlanChecks: builder.mutation<unknown, { code: string; sessionId: string }>({
      query: ({ sessionId }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.PLAN_CHECKS_RUN(sessionId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { code }) => [readinessTag(code), itemTag(code)],
    }),
  }),
});

export const {
  useGetRoadmapCloseReadinessQuery,
  useCloseRoadmapPlanMutation,
  useSendRoadmapPlanMessageMutation,
  useRunRoadmapPlanChecksMutation,
  useGetRoadmapPlanStateQuery,
  useRunRoadmapItemChecksMutation,
  useResolveRoadmapFindingMutation,
  useSetRoadmapSuccessMeasureMutation,
  useRaiseRoadmapCeilingMutation,
  useTakeOverRoadmapPlanningMutation,
} = roadmapPlanningAPI;
