import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Notes (12-15): saved from Home's Note kind through the composer (`kind: "note"`), listed in
 * Recent chats through the composer's chats list (`kind: "note"`), and opened read-only here. A note is never edited; its author may withdraw one, which
 * hides it and keeps its words. ally-be `src/product-hub/notes`; needs the `product_hub` toggle.
 */
export interface HubNote {
  id: string;
  title: string;
  body: string;
  /** Who wrote it: a person, or (later) the product PM Agent. */
  source: "person" | "pm_agent";
  /** How the words came in. */
  input: "typed" | "spoken";
  authorName: string | null;
  createdAt: string;
  withdrawnAt: string | null;
}

// Notes share the ideas tag: a withdraw refreshes Recent chats (the composer's chats list).
const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];

export const productHubNotesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubNote: builder.query<HubNote, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.NOTE(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    withdrawHubNote: builder.mutation<HubNote, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.NOTE_WITHDRAW(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
  }),
});

export const { useGetHubNoteQuery, useWithdrawHubNoteMutation } = productHubNotesApi;
