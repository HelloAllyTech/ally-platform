import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab (ally-be `src/roleplay-lab`, every route behind the `roleplay_lab` toggle).
 * ally-be reads the catalog from the roleplay worker, records each run and opens the room; the
 * session itself runs over LiveKit (pages/RoleplayLab/useRoleplayLabSession.ts). The worker sends
 * the run's log to ally-be when it ends, and staff add feedback on the run, and comments on words
 * in its conversation, here. The ingredients catalog (shared building blocks roleplays are made
 * from) is relayed from the worker too. Practice runs are runs an AI counselor (a practice player)
 * plays by text, with no room; they are listed with people's runs and marked.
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
  /** Shared ingredients it is built from, pinned: `ING-005@1.0.0`. */
  ingredients?: string[];
  /** Runs recorded under its code, and feedback and comments left on them (added by ally-be). */
  runCount?: number;
  feedbackCount?: number;
  commentCount?: number;
}

/**
 * An AI counselor that plays a roleplay by text in a set style (ally-ai-learn
 * app/ingredients/practice.py), so a roleplay gets runs before people play it.
 */
export interface RoleplayLabPracticePlayer {
  /** `listener`, `warms-up`, `fixer`, `rusher` or `judge`. */
  key: string;
  name: string;
  style: string;
}

export interface RoleplayLabCatalog {
  roleplays: RoleplayLabRoleplay[];
  /** Empty or absent when the roleplay worker is too old to have practice players. */
  practicePlayers?: RoleplayLabPracticePlayer[];
}

export interface RoleplayLabPracticeRunsInput {
  roleplayId: string;
  /** Player keys, 1 to 5, each once. */
  players: string[];
  /** 1 to 3. */
  runsEach: number;
  /** 4 to 20; ally-be's default is 12. */
  turns?: number;
}

export interface RoleplayLabPracticeRuns {
  runs: { runId: string; runRef: string; player: string }[];
  usedToday: number;
  dailyLimit: number;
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
  /**
   * The practice player's key when an AI counselor played it by text; null (or absent, from an
   * older ally-be) when a person played. `playedBy` is then the staff member who started it.
   */
  practicePlayer?: string | null;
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

/** Whose runs to list: people's, practice players', or both (ally-be's default). */
export type RoleplayLabRunPlayers = "people" | "practice" | "all";

export interface RoleplayLabRunsFilter {
  code?: string;
  mine?: boolean;
  before?: number;
  players?: RoleplayLabRunPlayers;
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

/** A group of ingredients, as the catalog orders them (ally-ai-learn app/ingredients/catalog.py). */
export interface RoleplayLabIngredientGroup {
  key: string;
  title: string;
  summary: string;
}

/** ready: a roleplay uses it. draft: built, not yet used or awaiting review. planned: described. */
export type RoleplayLabIngredientStatus = "ready" | "draft" | "planned";

/** A shared building block for Lab roleplays, with its doc for staff. */
export interface RoleplayLabIngredient {
  /** `ING-001`: what staff and Claude Code call it. */
  code: string;
  id: string;
  name: string;
  group: string;
  status: RoleplayLabIngredientStatus;
  /** lab: every roleplay gets it. recipe: a roleplay picks it and pins a version. */
  scope: "lab" | "recipe";
  version: string | null;
  summary: string;
  /** Who must review it, and what, if anyone: read after "Needs review by". */
  review: string | null;
  /** Paths from the monorepo root. */
  source: string[];
  usedBy: {
    code: string;
    title: string;
    /** The version it pinned; null when every roleplay gets it from the Lab. */
    pinned: string | null;
    /** Why that pin can't be used today, if so. */
    problem: string | null;
  }[];
  /** Markdown. */
  doc: string;
}

export interface RoleplayLabIngredientCatalog {
  groups: RoleplayLabIngredientGroup[];
  ingredients: RoleplayLabIngredient[];
}

export const roleplayLabApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabRoleplays: builder.query<RoleplayLabCatalog, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.ROLEPLAYS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    getRoleplayLabIngredients: builder.query<RoleplayLabIngredientCatalog, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.INGREDIENTS, method: HttpMethod.GET }),
      // Changes only with a deploy of the roleplay worker.
      keepUnusedDataFor: 600,
    }),
    startRoleplayLabSession: builder.mutation<
      RoleplayLabSession,
      { roleplayId: string; language?: string }
    >({
      query: body => ({ url: ApiEndpoints.ROLEPLAY_LAB.SESSIONS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS, TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    // Records one run per player per `runsEach` and queues them on the worker; they play by text
    // in the background and appear under Runs as their logs arrive.
    startRoleplayLabPracticeRuns: builder.mutation<
      RoleplayLabPracticeRuns,
      RoleplayLabPracticeRunsInput
    >({
      query: body => ({
        url: ApiEndpoints.ROLEPLAY_LAB.PRACTICE_RUNS,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RUNS, TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    getRoleplayLabRuns: builder.query<RoleplayLabRunPage, RoleplayLabRunsFilter>({
      query: ({ code, mine, before, players }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RUNS,
        method: HttpMethod.GET,
        params: {
          ...(code ? { code } : {}),
          ...(mine ? { mine: true } : {}),
          ...(before ? { before } : {}),
          ...(players ? { players } : {}),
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
  useGetRoleplayLabIngredientsQuery,
  useStartRoleplayLabSessionMutation,
  useStartRoleplayLabPracticeRunsMutation,
  useGetRoleplayLabRunsQuery,
  useGetRoleplayLabRunQuery,
  useAddRoleplayLabFeedbackMutation,
  useAddRoleplayLabCommentMutation,
  useGetRoleplayLabAgentKeysQuery,
  useCreateRoleplayLabAgentKeyMutation,
  useRevokeRoleplayLabAgentKeyMutation,
} = roleplayLabApi;
