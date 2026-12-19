import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * MESH5 §2e: shared model wisdom, Ally staff only (`v1/admin/model-router/wisdom`, the Models &
 * routing gate). Off (`MESH_WISDOM_ENABLED`): every route 404s and the view isn't listed.
 */
export type WisdomSource = "live" | "bench" | "public";

export interface WisdomScoreRow {
  id?: string;
  day: string;
  job: string;
  model: string;
  /** "*": every privacy level. */
  privacyLevel: string | null;
  /** "*": every language. */
  language: string | null;
  source: WisdomSource;
  replies: number;
  accounts: number;
  /** False: below the evidence rule; every number is null. */
  enough: boolean;
  quality: number | null;
  costPerReplyMicros: number | null;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  askedAgainRate: number | null;
  handedOverRate: number | null;
  thumbsUp: number;
  thumbsDown: number;
}

export type ProposalStatus = "open" | "approved" | "rejected" | "snoozed" | "rolled_back";

export interface WisdomProposal {
  id: string;
  job: string;
  fromModel: string;
  toModel: string;
  why: "cheaper" | "better";
  status: ProposalStatus;
  evidence: Array<{ id: string | null; day: string; source: WisdomSource; model: string }>;
  expected: {
    quality: number | null;
    costPerReplyMicros: number | null;
    latencyP50Ms: number | null;
  };
  bots: number;
  snoozedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  decisions: Array<{
    action: "approve" | "reject" | "snooze" | "rollback";
    byUserId: number;
    note: string | null;
    at: string;
  }>;
}

export interface PublicBenchmark {
  id: string;
  name: string;
  onDate: string;
  model: string;
  jobType: string;
  score: number;
  link: string | null;
  enteredBy: number;
  updatedAt: string;
}

export type PublicBenchmarkInput = Omit<PublicBenchmark, "id" | "enteredBy" | "updatedAt">;

export interface WisdomOverview {
  rule: { minReplies: number; minAccounts: number };
  windowDays: number;
  jobs: string[];
  scores: WisdomScoreRow[];
  proposals: WisdomProposal[];
  benchmarks: PublicBenchmark[];
  history: Array<{
    job: string;
    beforeModel: string | null;
    afterModel: string | null;
    why: "manual" | "proposal" | "rollback";
    proposalId: string | null;
    byUserId: number;
    at: string;
  }>;
}

const BASE = "/v1/admin/model-router/wisdom";
const tag = { type: TAG_TYPES.MODEL_ROUTER, id: "wisdom" } as const;

export const wisdomApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getWisdom: builder.query<WisdomOverview, void>({
      query: () => ({ url: BASE, method: HttpMethod.GET }),
      providesTags: [tag],
    }),
    runWisdom: builder.mutation<{ day: string; proposed: number }, void>({
      query: () => ({ url: `${BASE}/run`, method: HttpMethod.POST, body: {} }),
      invalidatesTags: [tag],
    }),
    decideWisdomProposal: builder.mutation<
      WisdomProposal,
      {
        id: string;
        action: "approve" | "reject" | "snooze" | "rollback";
        note?: string;
        days?: number;
      }
    >({
      query: ({ id, action, ...body }) => ({
        url: `${BASE}/proposals/${encodeURIComponent(id)}/${action}`,
        method: HttpMethod.POST,
        body,
      }),
      // Approve and roll back change Models & routing's job map too.
      invalidatesTags: [tag, { type: TAG_TYPES.MODEL_ROUTER }],
    }),
    addPublicBenchmark: builder.mutation<PublicBenchmark, PublicBenchmarkInput>({
      query: body => ({ url: `${BASE}/benchmarks`, method: HttpMethod.POST, body }),
      invalidatesTags: [tag],
    }),
    removePublicBenchmark: builder.mutation<{ removed: true }, string>({
      query: id => ({
        url: `${BASE}/benchmarks/${encodeURIComponent(id)}`,
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: [tag],
    }),
  }),
});

export const {
  useGetWisdomQuery,
  useRunWisdomMutation,
  useDecideWisdomProposalMutation,
  useAddPublicBenchmarkMutation,
  useRemovePublicBenchmarkMutation,
} = wisdomApi;
