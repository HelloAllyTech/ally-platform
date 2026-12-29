import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** One check in a Course Lab report (ally-be `CourseCheckResult`). */
export interface CourseLabCheck {
  id: number;
  name: string;
  status: "pass" | "fail" | "not_run";
  /** A failing blocking check keeps the course from review. */
  blocking: boolean;
  problems: string[];
  note?: string;
}

export interface CourseLabReport {
  ready: boolean;
  estimatedMinutes: number | null;
  checks: CourseLabCheck[];
}

/** A course loaded from a course file (ally-be `CourseLabListEntry`). */
export interface CourseLabCourse {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  loadedAt: string;
  totalItems: number;
  report: CourseLabReport;
}

/** The Build tab's brief form (ally-be `CourseLabBriefFieldsDto`). */
export interface CourseLabBriefFields {
  learners?: string;
  outcomes?: string;
  skills?: string;
  minutes?: number;
  languages?: string;
}

export type CourseLabBuildStatus = "working" | "waiting" | "loaded" | "failed" | "stopped";

/** A Build-tab build in the list (ally-be `CourseLabBuildSummary`). */
export interface CourseLabBuildSummary {
  id: string;
  title: string | null;
  brief: string;
  status: CourseLabBuildStatus;
  trackId: string | null;
  ready: boolean | null;
  createdAt: string;
  updatedAt: string;
}

/** One line of a build's conversation: the person, the builder's words, or a tool it used. */
export interface CourseLabTurn {
  who: "person" | "builder" | "tool";
  text: string;
}

/** One build, as the Build tab shows it (ally-be `CourseLabBuildView`). */
export interface CourseLabBuild {
  id: string;
  brief: string;
  status: CourseLabBuildStatus;
  title: string | null;
  trackId: string | null;
  error: string | null;
  report: CourseLabReport | null;
  /** The course file as the builder last wrote it. */
  file: Record<string, unknown> | null;
  turns: CourseLabTurn[];
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  passes: number;
  maxPasses: number;
  createdAt: string;
  updatedAt: string;
}

const unwrap = <T>(response: T | { data: T }): T =>
  response && typeof response === "object" && "data" in (response as object)
    ? (response as { data: T }).data
    : (response as T);

export const courseLabAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** Re-runs every course's checks on the server, so it is fetched fresh on each visit. */
    getCourseLabCourses: builder.query<CourseLabCourse[], void>({
      query: () => ({ url: ApiEndpoints.COURSE_LAB.LIST, method: HttpMethod.GET }),
      transformResponse: (response: CourseLabCourse[] | { data: CourseLabCourse[] }) =>
        Array.isArray(response) ? response : (response?.data ?? []),
      keepUnusedDataFor: 0,
    }),
    getCourseLabBuilds: builder.query<CourseLabBuildSummary[], void>({
      query: () => ({ url: ApiEndpoints.COURSE_LAB.BUILDS, method: HttpMethod.GET }),
      transformResponse: (response: CourseLabBuildSummary[] | { data: CourseLabBuildSummary[] }) =>
        unwrap(response) ?? [],
      providesTags: [TAG_TYPES.COURSE_LAB_BUILDS],
    }),
    getCourseLabBuild: builder.query<CourseLabBuild, string>({
      query: id => ({ url: ApiEndpoints.COURSE_LAB.BUILD(id), method: HttpMethod.GET }),
      transformResponse: unwrap<CourseLabBuild>,
      providesTags: [TAG_TYPES.COURSE_LAB_BUILDS],
    }),
    createCourseLabBuild: builder.mutation<
      CourseLabBuild,
      { brief: string; fields?: CourseLabBriefFields }
    >({
      query: body => ({ url: ApiEndpoints.COURSE_LAB.BUILDS, method: HttpMethod.POST, body }),
      transformResponse: unwrap<CourseLabBuild>,
      invalidatesTags: [TAG_TYPES.COURSE_LAB_BUILDS],
    }),
    sayToCourseLabBuild: builder.mutation<CourseLabBuild, { id: string; message: string }>({
      query: ({ id, message }) => ({
        url: ApiEndpoints.COURSE_LAB.BUILD_MESSAGES(id),
        method: HttpMethod.POST,
        body: { message },
      }),
      transformResponse: unwrap<CourseLabBuild>,
      invalidatesTags: [TAG_TYPES.COURSE_LAB_BUILDS],
    }),
    stopCourseLabBuild: builder.mutation<CourseLabBuild, string>({
      query: id => ({ url: ApiEndpoints.COURSE_LAB.BUILD_STOP(id), method: HttpMethod.POST }),
      transformResponse: unwrap<CourseLabBuild>,
      invalidatesTags: [TAG_TYPES.COURSE_LAB_BUILDS],
    }),
  }),
});

export const {
  useGetCourseLabCoursesQuery,
  useGetCourseLabBuildsQuery,
  useGetCourseLabBuildQuery,
  useCreateCourseLabBuildMutation,
  useSayToCourseLabBuildMutation,
  useStopCourseLabBuildMutation,
} = courseLabAPI;
