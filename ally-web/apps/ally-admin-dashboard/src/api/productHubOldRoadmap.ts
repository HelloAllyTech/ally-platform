import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubEvidenceRule, HubPersonRef, HubRequirement } from "./productHub";

/**
 * The Old Roadmap dry run (docs/product-hub/chunks/chunk-03.md; CHUNK-03-NOTES.md "API").
 * ally-be `src/product-hub/old-roadmap`, `/v1/product-hub/old-roadmap/*`. Every route needs the
 * `product_hub` and `product_hub_settings` toggles. Nothing here writes outside the dry run's own
 * tables: the old Roadmap is only read. Value lists mirror ally-be `old-roadmap.constants.ts`.
 */

/** Ideas only (plan HP10): archived or declined work is a Closed idea, thin and stale a Not started one. */
export type OldRoadmapLanding = "closed" | "not_started" | "opportunity" | "idea";
export type OldRoadmapLandingReason =
  | "archived"
  | "declined"
  | "released"
  | "building_or_later"
  | "thin_and_stale"
  | "everything_else";
export type OldRoadmapRunStatus =
  | "running"
  | "done"
  | "stopped_at_cap"
  | "stopped"
  | "interrupted"
  | "failed";
export type OldRoadmapVerdict = "met" | "partly_met" | "missing";
export type OldRoadmapSkipReason =
  | "closed"
  | "not_started"
  | "built"
  | "end_person_text"
  | "not_reached"
  | "grading_failed";

export const OLD_ROADMAP_LANDINGS: OldRoadmapLanding[] = [
  "idea",
  "opportunity",
  "not_started",
  "closed",
];

export interface OldRoadmapRun {
  id: string;
  status: OldRoadmapRunStatus;
  model: string | null;
  capUsd: number;
  estimateUsd: number;
  costUsd: number;
  itemCount: number;
  toGradeCount: number;
  gradedCount: number;
  createdAt: string;
  finishedAt: string | null;
}

export interface OldRoadmapLandingCount {
  items: number;
  leftOut: number;
  graded: number;
}

export interface OldRoadmapRunSummary extends OldRoadmapRun {
  byLanding: Record<OldRoadmapLanding, OldRoadmapLandingCount>;
  thinAndStale: number;
  /** The interrupted check this one took over graded items from, and how many. */
  resumedFrom: { runId: string; graded: number } | null;
  /** This check was interrupted, is the latest, and today's Settings match: a new check picks
   *  up its graded items. */
  resumable: boolean;
  /** How many graded items a new check would take over. Built or released work is no longer
   *  graded, so its grades never carry and aren't counted. */
  resumableCount: number;
  criteria: { met: number; partlyMet: number; total: number };
}

export interface OldRoadmapListItem {
  id: string;
  code: string;
  title: string;
  oldType: string;
  oldStage: string;
  oldPlanStage: string | null;
  oldReviewState: string | null;
  landing: OldRoadmapLanding;
  overrideLanding: OldRoadmapLanding | null;
  effectiveLanding: OldRoadmapLanding;
  landingReason: OldRoadmapLandingReason;
  graded: boolean;
  skipReason: OldRoadmapSkipReason | null;
  leftOut: boolean;
  looksRight: boolean;
  questions: number;
  met: number;
  criteria: number;
}

export interface OldRoadmapItemPage {
  total: number;
  offset: number;
  items: OldRoadmapListItem[];
}

export interface OldRoadmapEvidence {
  sourceId: string;
  kind: "answer" | "source";
  label: string;
  quote: string;
}

export interface OldRoadmapCriterion {
  key: string;
  label: string;
  required: boolean;
  evidenceRule: HubEvidenceRule;
  verdict: OldRoadmapVerdict | null;
  evidence: OldRoadmapEvidence[];
  reason: string | null;
  note: string | null;
}

export interface OldRoadmapPiece {
  key: string;
  name: string;
  requirement: HubRequirement;
  criteria: OldRoadmapCriterion[];
}

export interface OldRoadmapQuestion {
  pieceKey: string;
  criterionKey: string;
  label: string;
  to:
    | { kind: "person"; userId: number | null; name: string | null }
    | { kind: "expertise"; tags: string[] };
}

export interface OldRoadmapItemDetail extends Omit<
  OldRoadmapListItem,
  "questions" | "met" | "criteria"
> {
  owner: HubPersonRef | null;
  typeKey: string;
  alsoMatched: OldRoadmapLandingReason[];
  costUsd: number;
  sources: { id: string; kind: "answer" | "source"; label: string }[];
  pendingQuestions: OldRoadmapQuestion[];
  pieces: OldRoadmapPiece[];
}

/** The copy into the Hub (chunk 10a): the first import and every refresh. */
export type OldRoadmapImportStatus =
  | "running"
  | "done"
  | "stopped"
  | "stopped_at_cap"
  | "interrupted"
  | "failed";

export interface OldRoadmapImportCounts {
  added: number;
  updated: number;
  closed: number;
  regraded: number;
  reused: number;
  unchanged: number;
  kept: number;
  leftOut: number;
  notReached: number;
  failed: number;
}

export interface OldRoadmapRefresh {
  id: string;
  trigger: "manual" | "scheduled";
  status: OldRoadmapImportStatus;
  model: string | null;
  capUsd: number;
  itemCount: number;
  costUsd: number;
  counts: OldRoadmapImportCounts;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface OldRoadmapImportState {
  /** Old items copied so far. 0 until the first import. */
  imported: number;
  latest: OldRoadmapRefresh | null;
  lastRefreshedAt: string | null;
  history: OldRoadmapRefresh[];
  dailyRefresh: boolean;
  capUsd: number;
}

export interface OldRoadmapReviewInput {
  runId: string;
  itemId: string;
  landsAs?: OldRoadmapLanding | null;
  leftOut?: boolean;
  looksRight?: boolean;
}

const tag = TAG_TYPES.PRODUCT_HUB_OLD_ROADMAP;
const all = [tag];
/** Refetch only after a write that went through: a refused one changed nothing. */
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);

export const productHubOldRoadmapApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** The last 20 checks, newest first. */
    getOldRoadmapRuns: builder.query<OldRoadmapRun[], void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_RUNS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getOldRoadmapRun: builder.query<OldRoadmapRunSummary, string>({
      query: runId => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_RUN(runId),
        method: HttpMethod.GET,
      }),
      providesTags: all,
      // Only the run on screen is polled: when it stops running, read the list of runs (and the
      // "Bring them over" panel it unlocks) again (audit 12-10 #8).
      async onQueryStarted(runId, { dispatch, getState, queryFulfilled }) {
        const prev = productHubOldRoadmapApi.endpoints.getOldRoadmapRun.select(runId)(
          getState() as never,
        ).data;
        try {
          const { data } = await queryFulfilled;
          if (prev?.status === "running" && data.status !== "running")
            dispatch(baseAPI.util.invalidateTags(all));
        } catch {
          // The run's own error state shows it.
        }
      },
    }),
    getOldRoadmapItems: builder.query<
      OldRoadmapItemPage,
      { runId: string; landing?: OldRoadmapLanding | null; offset?: number }
    >({
      query: ({ runId, landing, offset }) => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_ITEMS(runId),
        method: HttpMethod.GET,
        params: {
          ...(landing ? { landing } : {}),
          ...(offset ? { offset } : {}),
        },
      }),
      providesTags: all,
    }),
    getOldRoadmapItem: builder.query<OldRoadmapItemDetail, { runId: string; itemId: string }>({
      query: ({ runId, itemId }) => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_ITEM(runId, itemId),
        method: HttpMethod.GET,
      }),
      providesTags: all,
    }),
    /** Starts a check by hand. 409 while one runs; 400 when its estimate is over the cap. */
    startOldRoadmapRun: builder.mutation<
      { runId: string; estimateUsd: number; resumedFrom: string | null; resumedCount: number },
      void
    >({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_RUNS, method: HttpMethod.POST }),
      invalidatesTags: onSuccess,
    }),
    stopOldRoadmapRun: builder.mutation<void, string>({
      query: runId => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_RUN_STOP(runId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    /** The copy into the Hub (chunk 10a). 404 on an ally-be older than chunk 10a. */
    getOldRoadmapImport: builder.query<OldRoadmapImportState, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_IMPORT, method: HttpMethod.GET }),
      providesTags: all,
      // A copy into the Hub that finishes adds and changes ideas and Opportunities: re-read the
      // Hub's lists (audit 12-10 #9).
      async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        const prev = productHubOldRoadmapApi.endpoints.getOldRoadmapImport.select()(
          getState() as never,
        ).data;
        try {
          const { data } = await queryFulfilled;
          if (prev?.latest?.status === "running" && data.latest?.status !== "running")
            dispatch(baseAPI.util.invalidateTags([TAG_TYPES.PRODUCT_HUB_IDEAS]));
        } catch {
          // The panel's own error state shows it.
        }
      },
    }),
    /** "Bring them over" the first time, "Refresh" after. 409 while one runs. */
    startOldRoadmapImport: builder.mutation<{ refreshId: string }, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_IMPORT, method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : [tag, TAG_TYPES.PRODUCT_HUB_IDEAS]),
    }),
    stopOldRoadmapImport: builder.mutation<void, string>({
      query: refreshId => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_IMPORT_STOP(refreshId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, error) => (error ? [] : [tag, TAG_TYPES.PRODUCT_HUB_IDEAS]),
    }),
    /** The owner's review of one item. Only the dry run's own record changes. */
    reviewOldRoadmapItem: builder.mutation<OldRoadmapItemDetail, OldRoadmapReviewInput>({
      query: ({ runId, itemId, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.OLD_ROADMAP_ITEM(runId, itemId),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetOldRoadmapRunsQuery,
  useGetOldRoadmapRunQuery,
  useGetOldRoadmapItemsQuery,
  useGetOldRoadmapItemQuery,
  useStartOldRoadmapRunMutation,
  useStopOldRoadmapRunMutation,
  useReviewOldRoadmapItemMutation,
  useGetOldRoadmapImportQuery,
  useStartOldRoadmapImportMutation,
  useStopOldRoadmapImportMutation,
} = productHubOldRoadmapApi;
