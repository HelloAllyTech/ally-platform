import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { RoadmapTransfer } from "../types/roadmapV2";

/**
 * Hand-overs and claims (2026-12-02): anyone with the Idea role or above may ask to move a card's
 * builder or a draft's author to someone else, at any stage. Each is a request the recipient
 * accepts — the person it goes to for a hand-over, the current holder for a claim. Every decision
 * refreshes the lists, the drafts and the requests inbox (Roadmap v2's one tag type, own ids).
 */
const T = TAG_TYPES.ROADMAP_V2_ITEMS;
const listTag = { type: T, id: "LIST" } as const;
const draftsTag = { type: T, id: "DRAFTS" } as const;
const transfersTag = { type: T, id: "TRANSFERS" } as const;
const subjectTag = (t: Pick<RoadmapTransfer, "subject" | "code">) => ({
  type: T,
  id: t.subject === "draft" ? `DRAFT:${t.code.toUpperCase()}` : t.code.toUpperCase(),
});

export type TransferRequest =
  | { subject: "card" | "draft"; code: string; kind: "handover"; toUserId: number }
  | { subject: "card" | "draft"; code: string; kind: "claim" };

export interface RoadmapPerson {
  id: number;
  name: string;
  role: "idea" | "builder" | "owner";
}

export const roadmapTransfersAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    requestRoadmapTransfer: builder.mutation<RoadmapTransfer, TransferRequest>({
      query: ({ subject, code, ...body }) => ({
        url:
          subject === "draft"
            ? ApiEndpoints.ROADMAP_V2_FLOW.DRAFT_TRANSFER(code)
            : ApiEndpoints.ROADMAP_V2_FLOW.ITEM_TRANSFER(code),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, arg) => [listTag, draftsTag, transfersTag, subjectTag(arg)],
    }),

    getRoadmapTransfers: builder.query<
      { incoming: RoadmapTransfer[]; outgoing: RoadmapTransfer[] },
      void
    >({
      query: () => ({ url: ApiEndpoints.ROADMAP_V2_FLOW.TRANSFERS, method: HttpMethod.GET }),
      providesTags: [transfersTag],
    }),

    decideRoadmapTransfer: builder.mutation<
      RoadmapTransfer,
      { transfer: RoadmapTransfer; decision: "accept" | "decline" | "cancel" }
    >({
      query: ({ transfer, decision }) => ({
        url: ApiEndpoints.ROADMAP_V2_FLOW.TRANSFER_DECIDE(transfer.id, decision),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { transfer }) => [
        listTag,
        draftsTag,
        transfersTag,
        subjectTag(transfer),
      ],
    }),

    getRoadmapPeople: builder.query<{ people: RoadmapPerson[] }, void>({
      query: () => ({ url: ApiEndpoints.ROADMAP_V2_FLOW.PEOPLE, method: HttpMethod.GET }),
    }),
  }),
});

export const {
  useRequestRoadmapTransferMutation,
  useGetRoadmapTransfersQuery,
  useDecideRoadmapTransferMutation,
  useGetRoadmapPeopleQuery,
} = roadmapTransfersAPI;
