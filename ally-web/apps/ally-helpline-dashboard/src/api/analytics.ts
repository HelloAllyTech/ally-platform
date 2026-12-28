/**
 * This module provides all analytics and dashboard-related API endpoints including:
 * - Dashboard URL generation and management
 * - Counsellor statistics and performance metrics
 * - Analytics data retrieval and processing
 */

import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  CourseReminderSetting,
  MyCourseReminder,
  UpdateCourseReminderRequest,
  GetCounsellorStatsRequest,
  GetCounsellorStatsResponse,
  GetCourseAssessmentPairsResponse,
  GetCourseUsageTableRequest,
  GetCourseUsageTableResponse,
  GetDashboardUrlResponse,
  GetDashboardsResponse,
  GetLearnerUsageTableRequest,
  GetLearnerUsageTableResponse,
  LearnerEnrollment,
  LearnerScenarioAttempt,
  GetOrganizationMetricsRequest,
  GetOrganizationMetricsResponse,
  GetStatisticsChartRequest,
  GetStatisticsScopeOptionsRequest,
  CustomerCourseDetail,
  CustomerOrgCourses,
  CustomerOverview,
  RecordCustomerOutreachRequest,
  StatisticsInsights,
  UpdateStatisticsInsightStateRequest,
  StatisticsScopeOption,
  StatisticsChartLibrary,
  StatisticsChartResponse,
  RemoveLearnerEnrollmentRequest,
  ResetBranchingAttemptsRequest,
} from "@types";

import { baseAPI } from "./baseAPI";

const analyticsAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /**
     * Get dashboard URL by ID
     * @param {Object} data - Dashboard parameters
     * @param {string} data.dashboardId - Unique identifier for the dashboard
     * @returns {Promise<GetDashboardUrlResponse>} Dashboard URL response
     */
    getDashboardUrl: builder.query<GetDashboardUrlResponse, { dashboardId: string }>({
      query: ({ dashboardId }) => `${ApiEndpoints.ANALYTICS.GET_DASHBOARD}/${dashboardId}`,
    }),

    /**
     * Get available dashboards
     * Retrieves the list of all available dashboards that the user
     * has access to based on their permissions.
     * @returns {Promise<GetDashboardsResponse>} List of available dashboards
     */
    getDashboards: builder.query<GetDashboardsResponse, void>({
      query: () => ApiEndpoints.ANALYTICS.GET_DASHBOARD,
    }),

    /**
     * Get counsellor statistics
     * @param {GetCounsellorStatsRequest} params - Statistics request parameters
     * @returns {Promise<GetCounsellorStatsResponse>} Counsellor statistics data
     */
    getCounsellorStats: builder.query<GetCounsellorStatsResponse, GetCounsellorStatsRequest>({
      query: params => ({
        url: ApiEndpoints.ANALYTICS.GET_COUNSELLOR_STATS,
        method: HttpMethod.GET,
        params: params ? params : undefined,
      }),
    }),

    /**
     * Get organization metrics (tenant-admin native dashboard)
     * Tenant-scoped on the backend via the caller's JWT — no tenant id is
     * sent from the client.
     * @param {GetOrganizationMetricsRequest} params - Time range (30d/90d/12m)
     * @returns {Promise<GetOrganizationMetricsResponse>} Totals + per-bucket trends
     */
    getOrganizationMetrics: builder.query<
      GetOrganizationMetricsResponse,
      GetOrganizationMetricsRequest
    >({
      query: params => ({
        url: ApiEndpoints.ANALYTICS.GET_ORGANIZATION_METRICS,
        method: HttpMethod.GET,
        params,
      }),
    }),

    /**
     * The charts this tenant may add to its Statistics dashboard, each with
     * whether it can fill them. `enabled: false` means the new page is off for
     * the tenant and the existing Organization Metrics view stays.
     * Tenant-scoped on the backend via the caller's JWT.
     */
    getStatisticsChartLibrary: builder.query<StatisticsChartLibrary, void>({
      query: () => ({
        url: ApiEndpoints.ANALYTICS.GET_STATISTICS_CHART_LIBRARY,
        method: HttpMethod.GET,
      }),
      // A backend older than this build sends no `filters`: read that as "none".
      transformResponse: (library: StatisticsChartLibrary): StatisticsChartLibrary => ({
        ...library,
        charts: library.charts.map(chart => ({ ...chart, filters: chart.filters ?? [] })),
      }),
    }),

    /**
     * What is worth a look today and what is worth celebrating, for the caller's
     * organisation, minus what the caller has already put away.
     */
    getStatisticsInsights: builder.query<StatisticsInsights, void>({
      query: () => ({
        url: ApiEndpoints.ANALYTICS.GET_STATISTICS_INSIGHTS,
        method: HttpMethod.GET,
      }),
    }),

    /**
     * Marks an insight done, or snoozes it. The insight leaves the list at once
     * and comes back if the save fails.
     */
    updateStatisticsInsightState: builder.mutation<void, UpdateStatisticsInsightStateRequest>({
      query: body => ({
        url: ApiEndpoints.ANALYTICS.SET_STATISTICS_INSIGHT_STATE,
        method: HttpMethod.POST,
        body,
      }),
      async onQueryStarted({ fingerprint }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          analyticsAPI.util.updateQueryData("getStatisticsInsights", undefined, draft => {
            draft.attention = draft.attention.filter(i => i.fingerprint !== fingerprint);
            draft.celebrate = draft.celebrate.filter(i => i.fingerprint !== fingerprint);
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
    }),

    /**
     * How every customer organisation is doing, for Ally staff. Answers 404 or 403
     * to anyone else, so the Customers tab is offered only when this succeeds.
     */
    getCustomerStatistics: builder.query<CustomerOverview, void>({
      query: () => ({
        url: ApiEndpoints.ANALYTICS.GET_CUSTOMER_STATISTICS,
        method: HttpMethod.GET,
      }),
    }),

    /** How each course is doing in one organisation, for Ally staff. */
    getCustomerOrgCourses: builder.query<CustomerOrgCourses, string>({
      query: tenantId => ({
        url: ApiEndpoints.ANALYTICS.CUSTOMER_ORG_COURSES(tenantId),
        method: HttpMethod.GET,
      }),
    }),

    /** One course in one organisation, module by module, for Ally staff. */
    getCustomerOrgCourse: builder.query<
      CustomerCourseDetail,
      { tenantId: string; courseId: string }
    >({
      query: ({ tenantId, courseId }) => ({
        url: ApiEndpoints.ANALYTICS.CUSTOMER_ORG_COURSE(tenantId, courseId),
        method: HttpMethod.GET,
      }),
    }),

    /** Records that Ally staff got in touch with an organisation, then reads the list again. */
    recordCustomerOutreach: builder.mutation<void, RecordCustomerOutreachRequest>({
      query: body => ({
        url: ApiEndpoints.ANALYTICS.RECORD_CUSTOMER_OUTREACH,
        method: HttpMethod.POST,
        body,
      }),
      async onQueryStarted(_body, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            analyticsAPI.endpoints.getCustomerStatistics.initiate(undefined, {
              forceRefetch: true,
            }),
          );
        } catch {
          // The caller shows the failure.
        }
      },
    }),

    /** The courses, simulations or learners a card can be filtered by. */
    getStatisticsScopeOptions: builder.query<
      StatisticsScopeOption[],
      GetStatisticsScopeOptionsRequest
    >({
      query: params => ({
        url: ApiEndpoints.ANALYTICS.GET_STATISTICS_SCOPE_OPTIONS,
        method: HttpMethod.GET,
        params,
      }),
    }),

    /**
     * One library chart's data. Each chart on the dashboard fetches for itself,
     * so only the charts the admin has added are loaded.
     */
    getStatisticsChart: builder.query<StatisticsChartResponse, GetStatisticsChartRequest>({
      query: ({ id, ...params }) => ({
        url: ApiEndpoints.ANALYTICS.STATISTICS_CHART(id),
        method: HttpMethod.GET,
        params,
      }),
    }),

    /**
     * Get the per-learner usage table (tenant-admin dashboard).
     * Tenant-scoped on the backend via the caller's JWT, same as
     * getOrganizationMetrics — no tenant id is sent from the client.
     * @param {GetLearnerUsageTableRequest} params - Range, search, sort, pagination
     * @returns {Promise<GetLearnerUsageTableResponse>} One row per learner
     */
    getLearnerUsageTable: builder.query<GetLearnerUsageTableResponse, GetLearnerUsageTableRequest>({
      query: params => ({
        url: ApiEndpoints.ANALYTICS.GET_LEARNER_USAGE_TABLE,
        method: HttpMethod.GET,
        params,
      }),
    }),

    /**
     * Get the per-course usage table (tenant-admin dashboard).
     * Tenant-scoped on the backend via the caller's JWT. All-time — no range
     * param, unlike the learner-usage table.
     * @param {GetCourseUsageTableRequest} params - Search, sort, pagination
     * @returns {Promise<GetCourseUsageTableResponse>} One row per course
     */
    getCourseUsageTable: builder.query<GetCourseUsageTableResponse, GetCourseUsageTableRequest>({
      query: params => ({
        url: ApiEndpoints.ANALYTICS.GET_COURSE_USAGE_TABLE,
        method: HttpMethod.GET,
        params,
      }),
    }),

    /**
     * Pre/post assessment pairs of one course, with per-learner scores and a
     * cohort summary (tenant-admin dashboard). Tenant-scoped via the caller's JWT.
     */
    getCourseAssessmentPairs: builder.query<GetCourseAssessmentPairsResponse, string>({
      query: trackId => ({
        url: ApiEndpoints.ANALYTICS.COURSE_ASSESSMENT_PAIRS(trackId),
        method: HttpMethod.GET,
      }),
    }),

    /**
     * Scenario quizzes a learner has started but not passed (trainer view).
     * Tenant-scoped on the backend; needs `edit:learner-progress`.
     * @param {number} userId - The learner
     */
    getLearnerScenarioAttempts: builder.query<LearnerScenarioAttempt[], number>({
      query: userId => ({
        url: ApiEndpoints.ANALYTICS.LEARNER_SCENARIO_ATTEMPTS(userId),
        method: HttpMethod.GET,
      }),
      providesTags: (_result, _error, userId) => [
        { type: TAG_TYPES.LEARNER_SCENARIO_ATTEMPTS, id: userId },
      ],
    }),

    /**
     * Reopen a learner's attempts on one scenario quiz now, instead of waiting
     * out the 24-hour pause. Invalidates that learner's list so the row updates.
     */
    resetBranchingAttempts: builder.mutation<{ success: true }, ResetBranchingAttemptsRequest>({
      query: ({ trackItemId, userId }) => ({
        url: ApiEndpoints.ANALYTICS.RESET_BRANCHING_ATTEMPTS(trackItemId),
        method: HttpMethod.POST,
        body: { userId },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: TAG_TYPES.LEARNER_SCENARIO_ATTEMPTS, id: userId },
      ],
    }),

    /**
     * Give a learner back their one attempt at an assessment roleplay. The
     * earlier session and its report stay; the row drops out of the list.
     */
    reopenRoleplayAssessment: builder.mutation<{ success: true }, ResetBranchingAttemptsRequest>({
      query: ({ trackItemId, userId }) => ({
        url: ApiEndpoints.ANALYTICS.REOPEN_ROLEPLAY_ASSESSMENT(trackItemId),
        method: HttpMethod.POST,
        body: { userId },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: TAG_TYPES.LEARNER_SCENARIO_ATTEMPTS, id: userId },
      ],
    }),

    /**
     * The courses a learner is enrolled in (trainer view). Tenant-scoped on the
     * backend; needs `edit:learner-progress`.
     * @param {number} userId - The learner
     */
    getLearnerEnrollments: builder.query<LearnerEnrollment[], number>({
      query: userId => ({
        url: ApiEndpoints.ANALYTICS.LEARNER_ENROLLMENTS(userId),
        method: HttpMethod.GET,
      }),
      providesTags: (_result, _error, userId) => [
        { type: TAG_TYPES.LEARNER_ENROLLMENTS, id: userId },
      ],
    }),

    /**
     * Take a learner out of a course and clear their progress in it. Their
     * scenario attempts in that course go with it, so both lists refetch.
     */
    removeLearnerEnrollment: builder.mutation<{ success: true }, RemoveLearnerEnrollmentRequest>({
      query: ({ userId, trackEnrollmentId }) => ({
        url: ApiEndpoints.ANALYTICS.REMOVE_LEARNER_ENROLLMENT(userId, trackEnrollmentId),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: TAG_TYPES.LEARNER_ENROLLMENTS, id: userId },
        { type: TAG_TYPES.LEARNER_SCENARIO_ATTEMPTS, id: userId },
      ],
    }),

    /**
     * Course reminder settings for the caller's organisation (OPP-1055). Needs
     * `view:organization-metrics`; changing one needs `edit:learner-progress`.
     */
    getCourseReminders: builder.query<CourseReminderSetting[], void>({
      query: () => ({ url: ApiEndpoints.ANALYTICS.COURSE_REMINDERS, method: HttpMethod.GET }),
      providesTags: [{ type: TAG_TYPES.COURSE_REMINDERS, id: "ORG" }],
    }),

    updateCourseReminder: builder.mutation<CourseReminderSetting, UpdateCourseReminderRequest>({
      query: ({ trackId, ...body }) => ({
        url: ApiEndpoints.ANALYTICS.COURSE_REMINDER(trackId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: (_result, _error, { trackId }) => [
        { type: TAG_TYPES.COURSE_REMINDERS, id: "ORG" },
        { type: TAG_TYPES.COURSE_REMINDERS, id: trackId },
      ],
    }),

    /** Whether the learner gets reminders for this course, and can stop them. */
    getMyCourseReminder: builder.query<MyCourseReminder, string>({
      query: trackId => ({
        url: ApiEndpoints.ANALYTICS.MY_COURSE_REMINDER(trackId),
        method: HttpMethod.GET,
      }),
      providesTags: (_result, _error, trackId) => [
        { type: TAG_TYPES.COURSE_REMINDERS, id: trackId },
      ],
    }),

    updateMyCourseReminder: builder.mutation<
      MyCourseReminder,
      { trackId: string; optedOut: boolean }
    >({
      query: ({ trackId, optedOut }) => ({
        url: ApiEndpoints.ANALYTICS.MY_COURSE_REMINDER(trackId),
        method: HttpMethod.PUT,
        body: { optedOut },
      }),
      invalidatesTags: (_result, _error, { trackId }) => [
        { type: TAG_TYPES.COURSE_REMINDERS, id: trackId },
      ],
    }),
  }),
});

export const {
  useGetCourseRemindersQuery,
  useUpdateCourseReminderMutation,
  useGetMyCourseReminderQuery,
  useUpdateMyCourseReminderMutation,
  useGetCustomerStatisticsQuery,
  useGetCustomerOrgCoursesQuery,
  useGetCustomerOrgCourseQuery,
  useRecordCustomerOutreachMutation,
  useGetStatisticsInsightsQuery,
  useUpdateStatisticsInsightStateMutation,
  useGetStatisticsScopeOptionsQuery,
  useLazyGetDashboardUrlQuery,
  useGetDashboardsQuery,
  useLazyGetDashboardsQuery,
  useLazyGetCounsellorStatsQuery,
  useGetOrganizationMetricsQuery,
  useGetStatisticsChartLibraryQuery,
  useGetStatisticsChartQuery,
  useLazyGetStatisticsChartQuery,
  useGetLearnerUsageTableQuery,
  useGetCourseUsageTableQuery,
  useGetCourseAssessmentPairsQuery,
  useGetLearnerScenarioAttemptsQuery,
  useResetBranchingAttemptsMutation,
  useReopenRoleplayAssessmentMutation,
  useGetLearnerEnrollmentsQuery,
  useRemoveLearnerEnrollmentMutation,
} = analyticsAPI;
