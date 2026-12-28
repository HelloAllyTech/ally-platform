import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseAPI";

/** Learner tours (OPP-0508): the tours this learner has seen or skipped. */
export interface LearnerToursResponse {
  seen: string[];
}

const learnerToursAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    // No argument, so every tour on every page shares one cache entry.
    getLearnerTours: builder.query<LearnerToursResponse, void>({
      query: () => ({ url: ApiEndpoints.LEARNER_TOURS.MINE, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.LEARNER_TOURS],
      keepUnusedDataFor: 3600,
    }),
    markLearnerTourSeen: builder.mutation<LearnerToursResponse, string>({
      query: tourKey => ({
        url: ApiEndpoints.LEARNER_TOURS.MARK_SEEN(tourKey),
        method: HttpMethod.PUT,
      }),
      // Closed is closed: hide it at once, whatever the network does. A
      // failed save only means the tour may show once more next visit.
      async onQueryStarted(tourKey, { dispatch, queryFulfilled }) {
        dispatch(
          learnerToursAPI.util.updateQueryData("getLearnerTours", undefined, draft => {
            if (!draft.seen.includes(tourKey)) draft.seen.push(tourKey);
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          // Kept hidden for this visit on purpose; see above.
        }
      },
    }),
    resetLearnerTours: builder.mutation<LearnerToursResponse, void>({
      query: () => ({ url: ApiEndpoints.LEARNER_TOURS.MINE, method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.LEARNER_TOURS],
    }),
  }),
});

export const {
  useGetLearnerToursQuery,
  useMarkLearnerTourSeenMutation,
  useResetLearnerToursMutation,
} = learnerToursAPI;
