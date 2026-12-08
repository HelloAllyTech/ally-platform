import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Hub's Roadmap: Opportunities, their case, documents and leader (docs/product-hub/chunks/
 * chunk-08.md; CHUNK-08-NOTES.md). ally-be `src/product-hub/opportunities`,
 * `/v1/product-hub/roadmap*`, behind the per-user `product_hub` toggle. ally-be generates an
 * Opportunity when every needed piece locks and decides who may choose its leader.
 *
 * Shares the ideas' cache tag: a piece locking or reopening changes the Roadmap too.
 */

export type HubOpportunityStatus = "needs_leader" | "led" | "revisiting";

export interface HubPerson {
  userId: number;
  name: string | null;
}

export interface HubOpportunityRow {
  code: string;
  title: string;
  type: string | null;
  area: string | null;
  status: HubOpportunityStatus;
  leader: HubPerson | null;
  pieces: { locked: number; needed: number };
  becameAt: string;
  updatedAt: string;
}

export interface HubRoadmap {
  items: HubOpportunityRow[];
  counts: { all: number; needsLeader: number; revisiting: number };
}

export interface HubOpportunity {
  code: string;
  ideaId: string;
  title: string;
  type: string | null;
  area: string | null;
  status: HubOpportunityStatus;
  becameAt: string;
  lockedAt: string | null;
  case: string;
  evidence: { key: string; value: number; label: string }[];
  shapedBy: {
    people: { userId: number; name: string | null; raisedIt: boolean }[];
    answers: number;
    days: number | null;
  };
  leader: {
    current: HubPerson | null;
    chosenBy: HubPerson | null;
    chosenAt: string | null;
    decider: { userId: number | null; name: string | null; reason: string };
    canChoose: boolean;
    asBackup: boolean;
  };
  documents: {
    pieceKey: string;
    name: string;
    state: "open" | "locked";
    lockedAt: string | null;
    met: number;
    total: number;
  }[];
  decisions: {
    name: string | null;
    question: string;
    answer: string;
    piece: string | null;
    at: string;
  }[];
  answersCount: number;
  log: { kind: string; actor: HubPerson | null; detail: Record<string, unknown>; at: string }[];
}

export interface HubDocEvidence {
  kind: "answer" | "source";
  grade: "met" | "partly_met" | "missing";
  text: string | null;
  sourceLabel: string | null;
  sourceRef: string | null;
  by: string | null;
  at: string;
  counts: boolean;
}

export interface HubOpportunityDocument {
  code: string;
  title: string;
  pieceKey: string;
  pieceName: string;
  state: "open" | "locked";
  lockedAt: string | null;
  criteriaVersion: number;
  met: number;
  total: number;
  sections: {
    key: string;
    label: string;
    check: string;
    required: boolean;
    verdict: "met" | "partly_met" | "missing";
    evidence: HubDocEvidence[];
  }[];
  fileName: string;
  markdown: string;
}

export interface HubLeaderOption {
  userId: number;
  name: string | null;
  suggested: boolean;
  why: string | null;
  current: boolean;
}

const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubRoadmapApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubRoadmap: builder.query<HubRoadmap, void>({
      query: () => ({ url: P.ROADMAP, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOpportunity: builder.query<HubOpportunity, string>({
      query: code => ({ url: P.OPPORTUNITY(code), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOpportunityDocument: builder.query<
      HubOpportunityDocument,
      { code: string; pieceKey: string }
    >({
      query: ({ code, pieceKey }) => ({
        url: P.OPPORTUNITY_DOCUMENT(code, pieceKey),
        method: HttpMethod.GET,
      }),
      providesTags: all,
    }),
    getHubLeaderOptions: builder.query<{ people: HubLeaderOption[] }, string>({
      query: code => ({ url: P.OPPORTUNITY_LEADER_OPTIONS(code), method: HttpMethod.GET }),
      providesTags: all,
    }),
    chooseHubLeader: builder.mutation<HubOpportunity, { code: string; leaderUserId: number }>({
      query: ({ code, leaderUserId }) => ({
        url: P.OPPORTUNITY_LEADER(code),
        method: HttpMethod.POST,
        body: { leaderUserId },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
  }),
});

export const {
  useGetHubRoadmapQuery,
  useGetHubOpportunityQuery,
  useGetHubOpportunityDocumentQuery,
  useGetHubLeaderOptionsQuery,
  useChooseHubLeaderMutation,
} = productHubRoadmapApi;
