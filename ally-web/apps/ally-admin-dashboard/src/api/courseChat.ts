import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** One organisation's chat courses, as a platform admin set them. */
export interface CourseChatOrganisation {
  tenantId: string;
  /** Switched on for this organisation's learners. */
  on: boolean;
  /** Course ids chat is limited to; empty means every course. */
  courses: string[];
  /** What a course opens in when a learner taps it. */
  opensFirst: "chat" | "classic";
}

export interface CourseChatSettings {
  /** The master switch: off turns chat courses off everywhere. */
  enabled: boolean;
  organisations: CourseChatOrganisation[];
}

const SETTINGS_URL = "/v1/course-chat/admin/settings";

/**
 * Who has chat courses (ally-be `CourseChatAdminController`). The list covers every organisation,
 * so the routes admit unrestricted Ally platform admins only; anyone else gets a 403.
 */
const courseChatAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getCourseChatSettings: builder.query<CourseChatSettings, void>({
      query: () => ({ url: SETTINGS_URL, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.COURSE_CHAT_SETTINGS],
    }),
    updateCourseChatSettings: builder.mutation<CourseChatSettings, Partial<CourseChatSettings>>({
      query: body => ({ url: SETTINGS_URL, method: HttpMethod.PUT, body }),
      invalidatesTags: [TAG_TYPES.COURSE_CHAT_SETTINGS],
    }),
  }),
});

export const { useGetCourseChatSettingsQuery, useUpdateCourseChatSettingsMutation } = courseChatAPI;
