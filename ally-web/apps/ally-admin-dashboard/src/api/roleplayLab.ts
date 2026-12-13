import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab (ally-be `src/roleplay-lab`, every route behind the `roleplay_lab` toggle).
 * ally-be reads the catalog from the roleplay worker, records each run and opens the room; the
 * session itself runs over LiveKit (pages/RoleplayLab/useRoleplayLabSession.ts). The worker sends
 * the run's log to ally-be when it ends, and staff add feedback on the run, and comments on words
 * in its conversation, here.
 */

/** When an agent runs. hot: the player waits on it. warm: after each turn. cold: outside the call. */
export type RoleplayLabLane = "hot" | "warm" | "cold";

/** A roleplay's manifest, as its code declares it (ally-ai-learn app/core/roleplay_lab/contract.py). */
export interface RoleplayLabRoleplay {
  id: string;
  /** `LAB-001`: what staff and Claude Code call it. */
  code?: string;
  version: string;
  title: string;
  summary: string;
  trains: string[];
  languages: string[];
  cast: { name: string; role: string; lane: RoleplayLabLane }[];
  budgets: { first_audio_p95_s: number; model_calls_per_learner_turn: number };
  /** Runs recorded under its code, and feedback and comments left on them (added by ally-be). */
  runCount?: number;
  feedbackCount?: number;
  commentCount?: number;
}

export interface RoleplayLabSession {
  token: string;
  roomName: string;
  serverUrl: string;
  language: string;
  roleplay: RoleplayLabRoleplay;
  /** The run recorded for this session: `LAB-001-R12`. */
  runId: string;
  runRef: string;
}

export interface RoleplayLabPerson {
  id: number;
  name: string;
}

export interface RoleplayLabRunSummary {
  id: string;
  /** `LAB-001-R12`. */
  ref: string;
  runNumber: number;
  roleplayId: string;
  roleplayCode: string | null;
  roleplayTitle: string;
  roleplayVersion: string;
  language: string;
  playedBy: RoleplayLabPerson | null;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  endReason: string | null;
  /** False until the worker's log arrives. */
  hasLog: boolean;
  feedbackCount: number;
  averageRating: number | null;
  /** Comments on words in its conversation. */
  commentCount: number;
}

export interface RoleplayLabTranscriptLine {
  seq: number;
  t: number;
  speaker: "player" | "character";
  text: string;
  interrupted: boolean;
}

export interface RoleplayLabFeedback {
  id: string;
  runId: string;
  rating: number | null;
  whatWorked: string;
  whatToChange: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

/**
 * A comment on words selected in a run's conversation: from `startOffset` in the line whose seq
 * is `startSeq` to `endOffset` (not included) in line `endSeq`.
 */
export interface RoleplayLabComment {
  id: string;
  runId: string;
  startSeq: number;
  startOffset: number;
  endSeq: number;
  endOffset: number;
  /** The selected words, as ally-be copied them. */
  quote: string;
  speaker: "player" | "character" | "both";
  body: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

export interface RoleplayLabCommentInput {
  startSeq: number;
  startOffset: number;
  endSeq: number;
  endOffset: number;
  body: string;
}

export interface RoleplayLabRunDetail extends RoleplayLabRunSummary {
  transcript: RoleplayLabTranscriptLine[];
  activity: {
    seq: number;
    t: number;
    agent: string;
    kind: string;
    text: string;
    data: Record<string, unknown>;
  }[];
  report: Record<string, unknown> | null;
  trimmed: Record<string, number> | null;
  feedback: RoleplayLabFeedback[];
  /** In conversation order. */
  comments: RoleplayLabComment[];
}

export interface RoleplayLabRunPage {
  runs: RoleplayLabRunSummary[];
  nextBefore: number | null;
}

export interface RoleplayLabRunsFilter {
  code?: string;
  mine?: boolean;
  before?: number;
}

export interface RoleplayLabFeedbackInput {
  rating?: number;
  whatWorked?: string;
  whatToChange?: string;
}

export interface RoleplayLabAgentKey {
  id: string;
  label: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  owner: RoleplayLabPerson | null;
}

export const roleplayLabApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabRoleplays: builder.query<{ roleplays: RoleplayLabRoleplay[] }, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.ROLEPLAYS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    startRoleplayLabSession: builder.mutation<
      RoleplayLabSession,
      { roleplayId: string; language?: string }
    >({
      query: body => ({ url: ApiEndpoints.ROLEPLAY_LAB.SESSIONS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS, TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    getRoleplayLabRuns: builder.query<RoleplayLabRunPage, RoleplayLabRunsFilter>({
      query: ({ code, mine, before }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RUNS,
        method: HttpMethod.GET,
        params: {
          ...(code ? { code } : {}),
          ...(mine ? { mine: true } : {}),
          ...(before ? { before } : {}),
        },
      }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
    getRoleplayLabRun: builder.query<RoleplayLabRunDetail, string>({
      query: ref => ({ url: ApiEndpoints.ROLEPLAY_LAB.RUN(ref), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS],
    }),
    addRoleplayLabFeedback: builder.mutation<
      RoleplayLabFeedback,
      { ref: string } & RoleplayLabFeedbackInput
    >({
      query: ({ ref, ...body }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RUN_FEEDBACK(ref),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS, TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    addRoleplayLabComment: builder.mutation<
      RoleplayLabComment,
      { ref: string } & RoleplayLabCommentInput
    >({
      query: ({ ref, ...body }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RUN_COMMENTS(ref),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS, TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    getRoleplayLabAgentKeys: builder.query<{ keys: RoleplayLabAgentKey[] }, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.AGENT_KEYS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_KEYS],
    }),
    createRoleplayLabAgentKey: builder.mutation<{ id: string; key: string }, { label: string }>({
      query: body => ({ url: ApiEndpoints.ROLEPLAY_LAB.AGENT_KEYS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_KEYS],
    }),
    revokeRoleplayLabAgentKey: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.ROLEPLAY_LAB.AGENT_KEY(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_KEYS],
    }),
  }),
});

export const {
  useGetRoleplayLabRoleplaysQuery,
  useStartRoleplayLabSessionMutation,
  useGetRoleplayLabRunsQuery,
  useGetRoleplayLabRunQuery,
  useAddRoleplayLabFeedbackMutation,
  useAddRoleplayLabCommentMutation,
  useGetRoleplayLabAgentKeysQuery,
  useCreateRoleplayLabAgentKeyMutation,
  useRevokeRoleplayLabAgentKeyMutation,
} = roleplayLabApi;
