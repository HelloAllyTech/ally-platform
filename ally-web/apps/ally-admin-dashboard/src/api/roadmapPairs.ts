import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import type {
  RoadmapPairPickRequest,
  RoadmapPairPickResponse,
  RoadmapPairSkipResponse,
  RoadmapVotingState,
} from "@types";

import { baseAPI } from "./baseApi";

/**
 * The daily pairs. Opening a card from the email records it as the caller's pick in that pair;
 * opening the other card changes the pick. Idempotent: the same card twice answers `unchanged`.
 * The Voting tab reads its pair from `getNextRoadmapPair` and answers it with the same pick call,
 * or skips it; either answer drops the cached pair, so the next one is fetched.
 */
export const roadmapPairsAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    pickRoadmapPair: builder.mutation<RoadmapPairPickResponse, RoadmapPairPickRequest>({
      query: ({ pickId, opportunityId }) => ({
        url: ApiEndpoints.ROADMAP_PAIRS.PICK(pickId),
        method: HttpMethod.POST,
        body: { opportunityId },
      }),
      invalidatesTags: [TAG_TYPES.ROADMAP_PAIR_NEXT],
    }),
    // `count` asks for that many pairs at once (the Prioritize board's rows); none asks for one.
    getNextRoadmapPair: builder.query<RoadmapVotingState, { count?: number } | void>({
      query: arg => ({
        url: ApiEndpoints.ROADMAP_PAIRS.NEXT,
        method: HttpMethod.GET,
        params: arg && arg.count && arg.count > 1 ? { count: arg.count } : undefined,
      }),
      providesTags: [TAG_TYPES.ROADMAP_PAIR_NEXT],
    }),
    skipRoadmapPair: builder.mutation<RoadmapPairSkipResponse, { pickId: string }>({
      query: ({ pickId }) => ({
        url: ApiEndpoints.ROADMAP_PAIRS.SKIP(pickId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.ROADMAP_PAIR_NEXT],
    }),
  }),
});

export const {
  usePickRoadmapPairMutation,
  useGetNextRoadmapPairQuery,
  useSkipRoadmapPairMutation,
} = roadmapPairsAPI;
