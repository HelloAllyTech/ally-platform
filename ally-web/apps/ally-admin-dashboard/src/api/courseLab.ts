import { ApiEndpoints, HttpMethod } from "@constants";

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

export const courseLabAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** Re-runs every course's checks on the server, so it is fetched fresh on each visit. */
    getCourseLabCourses: builder.query<CourseLabCourse[], void>({
      query: () => ({ url: ApiEndpoints.COURSE_LAB.LIST, method: HttpMethod.GET }),
      transformResponse: (response: CourseLabCourse[] | { data: CourseLabCourse[] }) =>
        Array.isArray(response) ? response : (response?.data ?? []),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetCourseLabCoursesQuery } = courseLabAPI;
