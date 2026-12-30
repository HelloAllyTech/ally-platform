import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import { RoadmapItemDetail, RoadmapItemPatch, RoadmapMeRole, RoadmapNeedsYouSummary } from "@types";

import { baseAPI } from "./baseApi";

const listTag = { type: TAG_TYPES.ROADMAP_V2_ITEMS, id: "LIST" } as const;
const itemTag = (code: string) => ({ type: TAG_TYPES.ROADMAP_V2_ITEMS, id: code.toUpperCase() });

/**
 * Roadmap v2's read model (P2 contract).
 */
export const roadmapV2API = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /**
     * US-40: what waits on you — ideas (each with why) and agent work that is not an idea yet —
     * from the Roadmap's one notice API. The badge, the top tab and the Needs-you view read it.
     * Tagged with the list, so anything that changes an idea refetches it.
     */
    getRoadmapNeedsYou: builder.query<RoadmapNeedsYouSummary, void>({
      query: () => ({
        url: ApiEndpoints.ROADMAP_V2.NOTIFICATIONS,
        method: HttpMethod.GET,
        params: { view: "needs-you" },
      }),
      providesTags: [listTag],
    }),

    /** The caller's Roadmap role: anything other than none shows the Roadmap. */
    getRoadmapMeRole: builder.query<RoadmapMeRole, void>({
      query: () => ({ url: ApiEndpoints.ROADMAP_V2.ME_ROLE, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROADMAP_V2_ROLE],
    }),

    getRoadmapItem: builder.query<RoadmapItemDetail, string>({
      query: code => ({ url: ApiEndpoints.ROADMAP_V2.ITEM(code), method: HttpMethod.GET }),
      providesTags: (result, _error, code) => [itemTag(result?.code ?? code)],
    }),

    patchRoadmapItem: builder.mutation<
      RoadmapItemDetail,
      { code: string; patch: RoadmapItemPatch }
    >({
      query: ({ code, patch }) => ({
        url: ApiEndpoints.ROADMAP_V2.ITEM(code),
        method: HttpMethod.PATCH,
        body: patch,
      }),
      invalidatesTags: (_result, _error, { code }) => [itemTag(code), listTag],
    }),
  }),
});

export const {
  useGetRoadmapMeRoleQuery,
  useGetRoadmapNeedsYouQuery,
  useGetRoadmapItemQuery,
  usePrefetch: useRoadmapV2Prefetch,
  usePatchRoadmapItemMutation,
} = roadmapV2API;
