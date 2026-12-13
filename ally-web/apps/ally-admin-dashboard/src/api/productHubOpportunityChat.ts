import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * An Opportunity's chat, reopened (revamp R9): ask about it, or tell the Hub what changed. From
 * someone who may edit the PRD, a change gets a suggested edit that waits on the PRD as that
 * section's proposal (taken with `useReviewHubPrdSectionMutation`). ally-be
 * `src/product-hub/opportunity-chat`, `/v1/product-hub/opportunities/:code/chat`.
 */
export interface HubChatSuggestion {
  section: string;
  heading: string;
  /** The section's new Markdown, and as it stood when suggested. */
  markdown: string;
  before?: string;
  /** "Also affects Scope: …" */
  note: string | null;
  /** The PRD version it was suggested on: what taking it is checked against. */
  version: number;
  /** Waiting on the PRD, taken, or no longer waiting (rejected, or the PRD moved on). */
  state: "waiting" | "taken" | "closed";
}

export interface HubChatTurn {
  id: string;
  body: string;
  by: { userId: number | null; name: string | null };
  mine: boolean;
  at: string;
  status: "working" | "answered" | "failed";
  answer: string | null;
  citations: { kind?: string; id?: string; label?: string; path?: string }[];
  suggestion: HubChatSuggestion | null;
}

export interface HubOpportunityChat {
  code: string;
  /** May take a suggested edit: the idea's owner, the leader, the product owner. */
  canEdit: boolean;
  turns: HubChatTurn[];
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const chat = (code: string) => [{ type: tag, id: `chat:${code}` }];

export const productHubOpportunityChatApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubOpportunityChat: builder.query<HubOpportunityChat, string>({
      query: code => ({
        url: ApiEndpoints.PRODUCT_HUB.OPPORTUNITY_CHAT(code),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, code) => chat(code),
    }),
    sayHubOpportunityChat: builder.mutation<{ id: string }, { code: string; body: string }>({
      query: ({ code, body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.OPPORTUNITY_CHAT(code),
        method: HttpMethod.POST,
        body: { body },
      }),
      invalidatesTags: (_r, error, { code }) => (error ? [] : chat(code)),
    }),
  }),
});

export const { useGetHubOpportunityChatQuery, useSayHubOpportunityChatMutation } =
  productHubOpportunityChatApi;

/** Once the Hub has answered, Needs you (and the rest of the Hub) may have changed. */
export const hubChatAnswered = () =>
  productHubOpportunityChatApi.util.invalidateTags([TAG_TYPES.PRODUCT_HUB_IDEAS]);
