import { ApiEndpoints, HttpMethod } from "@constants";
import type { RoadmapPairPickRequest, RoadmapPairPickResponse } from "@types";

import { baseAPI } from "./baseApi";

/**
 * The daily email's pairs. Opening a card from the email records it as the caller's pick in that
 * pair; opening the other card changes the pick. Idempotent: the same card twice answers
 * `unchanged`.
 */
export const roadmapPairsAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    pickRoadmapPair: builder.mutation<RoadmapPairPickResponse, RoadmapPairPickRequest>({
      query: ({ pickId, opportunityId }) => ({
        url: ApiEndpoints.ROADMAP_PAIRS.PICK(pickId),
        method: HttpMethod.POST,
        body: { opportunityId },
      }),
    }),
  }),
});

export const { usePickRoadmapPairMutation } = roadmapPairsAPI;
