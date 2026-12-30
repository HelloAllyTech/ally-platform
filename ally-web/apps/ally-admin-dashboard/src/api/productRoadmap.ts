import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  RoadmapBugReportBody,
  RoadmapBugReportResponse,
  RoadmapMyBugReports,
  RoadmapInterviewNote,
  RoadmapListEnvelope,
  RoadmapOpportunity,
  RoadmapTaxonomyItem,
  RoadmapStrategyGoal,
  RoadmapStrategyGoalsResponse,
  RoadmapRankWeights,
  RoadmapBulkAssessResult,
} from "@types";

import { baseAPI } from "./baseApi";

export const productRoadmapAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** For the ?opportunity=<id> deep link, where the row may not be on the current page. */
    getRoadmapOpportunity: builder.query<RoadmapOpportunity, string>({
      query: id => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.OPPORTUNITY_BY_ID(id),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id }],
    }),

    /**
     * File a bug from the roadmap's "Report a bug" button.
     *
     * Invalidates the Bug Hunter findings list and NOT the roadmap board, which is the
     * whole point: a bug lands in Bug Hunter's table and never appears on the board, so
     * invalidating the board would refetch a list that provably cannot have changed, and
     * failing to invalidate the findings list would leave a triager staring at a table
     * missing the row they just filed.
     */
    createRoadmapBugReport: builder.mutation<RoadmapBugReportResponse, RoadmapBugReportBody>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.BUG_REPORTS,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [
        { type: TAG_TYPES.BUG_HUNTER_FINDINGS, id: "LIST" },
        { type: TAG_TYPES.BUG_HUNTER_FINDINGS, id: "MINE" },
      ],
    }),

    /** The caller's own bug reports, each with one plain status (US-12). Own reports only. */
    getMyRoadmapBugReports: builder.query<RoadmapMyBugReports, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.BUG_REPORTS_MINE,
        method: HttpMethod.GET,
      }),
      providesTags: [{ type: TAG_TYPES.BUG_HUNTER_FINDINGS, id: "MINE" }],
    }),

    // ── taxonomy ──────────────────────────────────────────────────────────────
    getRoadmapProductGoals: builder.query<RoadmapTaxonomyItem[], void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.PRODUCT_GOALS,
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.PRODUCT_ROADMAP_GOALS],
    }),

    /** How many opportunities each goal is on — shown before a delete un-assigns them. */
    getRoadmapProductGoalUsage: builder.query<Record<string, number>, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.PRODUCT_GOALS_USAGE,
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.PRODUCT_ROADMAP_GOALS],
    }),

    createRoadmapProductGoal: builder.mutation<RoadmapTaxonomyItem, { name: string }>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.PRODUCT_GOALS,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.PRODUCT_ROADMAP_GOALS],
    }),

    renameRoadmapProductGoal: builder.mutation<RoadmapTaxonomyItem, { id: string; name: string }>({
      query: ({ id, name }) => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.PRODUCT_GOAL_BY_ID(id),
        method: HttpMethod.PATCH,
        body: { name },
      }),
      // A rename cascades to every opportunity via the FK, so the whole list is stale.
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_GOALS,
        { type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id: "LIST" },
        TAG_TYPES.PRODUCT_ROADMAP_FACETS,
      ],
    }),

    deleteRoadmapProductGoal: builder.mutation<void, string>({
      query: id => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.PRODUCT_GOAL_BY_ID(id),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: [TAG_TYPES.PRODUCT_ROADMAP_GOALS],
    }),

    // ── strategy goals & composite rank ───────────────────────────────────────
    getRoadmapStrategyGoals: builder.query<RoadmapStrategyGoalsResponse, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.STRATEGY_GOALS,
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS],
    }),

    createRoadmapStrategyGoal: builder.mutation<
      { goal: RoadmapStrategyGoal; unassessed: number },
      { name: string }
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.STRATEGY_GOALS,
        method: HttpMethod.POST,
        body,
      }),
      // Adding a goal grows the coverage denominator, so EVERY score changes — the opportunity
      // list is stale, not just the goal list.
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS,
        { type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id: "LIST" },
      ],
    }),

    renameRoadmapStrategyGoal: builder.mutation<RoadmapStrategyGoal, { id: string; name: string }>({
      query: ({ id, name }) => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.STRATEGY_GOAL_BY_ID(id),
        method: HttpMethod.PATCH,
        body: { name },
      }),
      // Verdicts cascade to the new name, so scores do NOT change — but the stored verdict
      // labels the drawer shows do.
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS,
        TAG_TYPES.PRODUCT_ROADMAP_GOAL_IMPACT,
      ],
    }),

    deleteRoadmapStrategyGoal: builder.mutation<{ discardedVerdicts: number }, string>({
      query: id => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.STRATEGY_GOAL_BY_ID(id),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS,
        TAG_TYPES.PRODUCT_ROADMAP_GOAL_IMPACT,
        { type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id: "LIST" },
      ],
    }),

    getRoadmapRankWeights: builder.query<RoadmapRankWeights, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.RANK_WEIGHTS,
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.PRODUCT_ROADMAP_RANK_WEIGHTS],
    }),

    updateRoadmapRankWeights: builder.mutation<RoadmapRankWeights, Partial<RoadmapRankWeights>>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.RANK_WEIGHTS,
        method: HttpMethod.PATCH,
        body,
      }),
      // Costs nothing but a re-sort — no LLM calls — but the re-sort is the whole point, so the
      // list has to refetch.
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_RANK_WEIGHTS,
        { type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id: "LIST" },
      ],
    }),

    assessMissingRoadmapGoalImpact: builder.mutation<RoadmapBulkAssessResult, void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.STRATEGY_GOALS_ASSESS_MISSING,
        method: HttpMethod.POST,
      }),
      invalidatesTags: [
        TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS,
        TAG_TYPES.PRODUCT_ROADMAP_GOAL_IMPACT,
        { type: TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES, id: "LIST" },
      ],
    }),

    // ── interview notes ───────────────────────────────────────────────────────
    getRoadmapInterviewNotes: builder.query<
      RoadmapListEnvelope<RoadmapInterviewNote>,
      { search?: string; limit?: number; offset?: number } | void
    >({
      query: params => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.INTERVIEW_NOTES,
        method: HttpMethod.GET,
        params: params || undefined,
      }),
      providesTags: [TAG_TYPES.PRODUCT_ROADMAP_INTERVIEWS],
    }),

    createRoadmapInterviewNote: builder.mutation<
      RoadmapInterviewNote,
      Partial<RoadmapInterviewNote>
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.INTERVIEW_NOTES,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.PRODUCT_ROADMAP_INTERVIEWS],
    }),

    updateRoadmapInterviewNote: builder.mutation<
      RoadmapInterviewNote,
      { id: string; body: Partial<RoadmapInterviewNote> }
    >({
      query: ({ id, body }) => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.INTERVIEW_NOTE_BY_ID(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: [TAG_TYPES.PRODUCT_ROADMAP_INTERVIEWS],
    }),

    deleteRoadmapInterviewNote: builder.mutation<void, string>({
      query: id => ({
        url: ApiEndpoints.PRODUCT_ROADMAP.INTERVIEW_NOTE_BY_ID(id),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: [TAG_TYPES.PRODUCT_ROADMAP_INTERVIEWS],
    }),
  }),
});

export const {
  useGetRoadmapOpportunityQuery,
  useCreateRoadmapBugReportMutation,
  useGetMyRoadmapBugReportsQuery,
  useGetRoadmapProductGoalsQuery,
  useGetRoadmapProductGoalUsageQuery,
  useCreateRoadmapProductGoalMutation,
  useRenameRoadmapProductGoalMutation,
  useDeleteRoadmapProductGoalMutation,
  useGetRoadmapStrategyGoalsQuery,
  useCreateRoadmapStrategyGoalMutation,
  useRenameRoadmapStrategyGoalMutation,
  useDeleteRoadmapStrategyGoalMutation,
  useGetRoadmapRankWeightsQuery,
  useUpdateRoadmapRankWeightsMutation,
  useAssessMissingRoadmapGoalImpactMutation,
  useGetRoadmapInterviewNotesQuery,
  useCreateRoadmapInterviewNoteMutation,
  useUpdateRoadmapInterviewNoteMutation,
  useDeleteRoadmapInterviewNoteMutation,
} = productRoadmapAPI;
