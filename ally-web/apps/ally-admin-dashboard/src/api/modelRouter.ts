import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** MESH1: the model router's state and its emergency switch (Ally admin). */
export interface ModelRouterSettings {
  /** MODEL_ROUTER_ENABLED in this environment. Off: every good bot call takes today's path. */
  routerEnabled: boolean;
  /** The good bot jobs switched on to go through OpenRouter. */
  jobsOn: string[];
  /** Emergency: every switched-on job goes straight to its vendor. */
  sendAllDirect: boolean;
  updatedBy?: number | null;
  updatedAt?: string | null;
}

export const modelRouterAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getModelRouterSettings: builder.query<ModelRouterSettings, void>({
      query: () => ({
        url: ApiEndpoints.SETTINGS.MODEL_ROUTER,
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
    updateModelRouterSettings: builder.mutation<ModelRouterSettings, { sendAllDirect: boolean }>({
      query: body => ({
        url: ApiEndpoints.SETTINGS.MODEL_ROUTER,
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: [TAG_TYPES.MODEL_ROUTER],
    }),
  }),
});

export const { useGetModelRouterSettingsQuery, useUpdateModelRouterSettingsMutation } =
  modelRouterAPI;
