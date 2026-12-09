import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubNeedsYou } from "./productHubNeedsYou";

/**
 * The Hub product owner's "outside the strategy bets" decisions (ally-be
 * `POST /v1/product-hub/needs-you/decisions/:id/accept|decline`). Accept lets the Strategy fit
 * check settle without a named bet; Decline sends the idea owner back to name one. Shares the
 * ideas' cache tag: either changes the idea page's interview.
 */
const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);

export const productHubBetDecisionsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    decideHubBet: builder.mutation<
      HubNeedsYou,
      { decisionId: string; accept: boolean; note?: string }
    >({
      query: ({ decisionId, accept, note }) => ({
        url: ApiEndpoints.PRODUCT_HUB.NEEDS_YOU_BET_DECISION(
          decisionId,
          accept ? "accept" : "decline",
        ),
        method: HttpMethod.POST,
        body: note ? { note } : {},
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const { useDecideHubBetMutation } = productHubBetDecisionsApi;
