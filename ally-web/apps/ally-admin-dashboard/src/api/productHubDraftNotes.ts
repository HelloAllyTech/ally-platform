import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Notes in an idea's draft PRD margin (revamp R6): select text, then ask the Hub about it or
 * comment for people. ally-be `src/product-hub/draft-notes`, `/v1/product-hub/ideas/:id/notes*`.
 * Anyone with the Hub, on an idea In interview or an Opportunity.
 */
export interface HubNotePerson {
  userId: number | null;
  name: string | null;
}

export interface HubDraftNote {
  id: string;
  kind: "hub" | "comment";
  pieceId: string | null;
  quote: string | null;
  body: string;
  by: HubNotePerson;
  at: string;
  mine: boolean;
  /** A question to the Hub: its answer, once the Hub has one. */
  hub: {
    status: "working" | "answered" | "failed" | null;
    answer: string | null;
    citations: { kind?: string; id?: string; label?: string; path?: string }[];
  } | null;
  resolvedAt: string | null;
  canResolve: boolean;
  replies: { id: string; body: string; by: HubNotePerson; at: string; mine?: boolean }[];
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const note = (ideaId: string) => [{ type: tag, id: `notes:${ideaId}` }];

export const productHubDraftNotesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubDraftNotes: builder.query<{ owner?: HubNotePerson; notes: HubDraftNote[] }, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_NOTES(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => note(id),
    }),
    addHubDraftNote: builder.mutation<
      { id: string },
      { ideaId: string; kind: "hub" | "comment"; body: string; quote?: string; pieceId?: string }
    >({
      query: ({ ideaId, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_NOTES(ideaId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error, { ideaId }) => (error ? [] : note(ideaId)),
    }),
    replyHubDraftNote: builder.mutation<
      { id: string },
      { ideaId: string; noteId: string; body: string }
    >({
      query: ({ ideaId, noteId, body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_NOTE_REPLIES(ideaId, noteId),
        method: HttpMethod.POST,
        body: { body },
      }),
      // Replying or resolving clears the thread from Needs you (revamp R7), so the Hub reads again.
      invalidatesTags: (_r, error, { ideaId }) =>
        error ? [] : [...note(ideaId), TAG_TYPES.PRODUCT_HUB_IDEAS],
    }),
    resolveHubDraftNote: builder.mutation<
      { resolved: boolean },
      { ideaId: string; noteId: string }
    >({
      query: ({ ideaId, noteId }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_NOTE_RESOLVE(ideaId, noteId),
        method: HttpMethod.POST,
      }),
      // Replying or resolving clears the thread from Needs you (revamp R7), so the Hub reads again.
      invalidatesTags: (_r, error, { ideaId }) =>
        error ? [] : [...note(ideaId), TAG_TYPES.PRODUCT_HUB_IDEAS],
    }),
  }),
});

export const {
  useGetHubDraftNotesQuery,
  useAddHubDraftNoteMutation,
  useReplyHubDraftNoteMutation,
  useResolveHubDraftNoteMutation,
} = productHubDraftNotesApi;
