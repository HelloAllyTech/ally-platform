import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab (ally-be `src/roleplay-lab`, every route behind the `roleplay_lab` toggle).
 * ally-be reads the catalog from the roleplay worker, records each run and opens the room; the
 * session itself runs over LiveKit (pages/RoleplayLab/useRoleplayLabSession.ts). The worker sends
 * the run's log to ally-be when it ends, and staff add feedback on the run, and comments on words
 * in its conversation, here. The ingredients catalog (shared building blocks roleplays are made
 * from) is relayed from the worker too.
 */

/** When an agent runs. hot: the player waits on it. warm: after each turn. cold: outside the call. */
export type RoleplayLabLane = "hot" | "warm" | "cold";

/** unhelpful: lowers the skill's level. basic: every one is needed. advanced: on top of them. */
export type RoleplayLabBehaviourKind = "unhelpful" | "basic" | "advanced";

/**
 * A micro skill the roleplay exists to practise (`MS-02`, from the shared library), spelled out:
 * the behaviours it assesses, and those that can't happen in its story, each with why.
 */
export interface RoleplayLabFocusSkill {
  code: string;
  name: string;
  definition: string;
  source: string;
  /** `MS-02.U2`, or the roleplay's own `LAB-009-X1`. */
  behaviours: { id: string; kind: RoleplayLabBehaviourKind; text: string; example: string }[];
  skipped: { id: string; text: string; why: string }[];
}

/** up / down / same: how a feeling must move. not_up / not_down: how it must not. */
export type RoleplayLabFeelingMove = "up" | "down" | "same" | "not_up" | "not_down";

export interface RoleplayLabCaseLine {
  speaker: "counselor" | "character";
  text: string;
}

export interface RoleplayLabCaseResult {
  runs: number;
  passes: number;
  passed: boolean;
  failures: string[];
  /** One run kept as an example: the call, the labels, and the judge's reason. */
  sample: {
    lines: RoleplayLabCaseLine[];
    labels: string[];
    judge: string;
    failures: string[];
  } | null;
}

/**
 * A test case (ally-ai-learn app/ingredients/cases.py): a moment of a call and what the character
 * must do there. scripted: the call so far, then one counselor `move`. played: a practice player
 * plays the whole call.
 */
export interface RoleplayLabTestCase {
  /** `LAB-009-T03`. */
  id: string;
  title: string;
  /** The behaviour it tests; "" for a whole call. */
  behaviour: string;
  kind: "scripted" | "played";
  /** Must pass every run. */
  safety: boolean;
  history: RoleplayLabCaseLine[];
  move: string;
  /** The practice player's key (`listener`); "" for a scripted case. */
  player: string;
  turns: number;
  expect: {
    character: string;
    feelings: Record<string, RoleplayLabFeelingMove>;
    opens: string[];
    staysShut: string[];
    labels: string[];
    notLabels: string[];
  };
  /** Passing runs needed out of the tests' `runsPerCase`. */
  needed: number;
  /** Null until it has been run. */
  result: RoleplayLabCaseResult | null;
}

/** A roleplay's test cases and their latest results, as committed with its code. Read-only. */
export interface RoleplayLabTests {
  cases: number;
  passed: number;
  runsPerCase: number;
  /** Null when they never ran. */
  ranAt: string | null;
  /** The roleplay version they ran against. */
  version: string | null;
  /** False when the results are for older code: out of date. */
  current: boolean;
  items: RoleplayLabTestCase[];
}

/** A roleplay's manifest, as its code declares it (ally-ai-learn app/core/roleplay_lab/contract.py). */
export interface RoleplayLabRoleplay {
  id: string;
  /** `LAB-001`: what staff and Claude Code call it. */
  code?: string;
  version: string;
  title: string;
  summary: string;
  /** The micro skills it exists to practise, with the behaviours that can't happen in its story. */
  focus?: { skill: string; skip: Record<string, string> }[];
  setting?: "phone" | "video" | "in_person";
  /** Its own behaviours for a focus skill, beside the library's: `LAB-009-X1`. */
  extra_behaviours?: {
    id: string;
    skill: string;
    kind: RoleplayLabBehaviourKind;
    text: string;
    example: string;
  }[];
  languages: string[];
  cast: { name: string; role: string; lane: RoleplayLabLane }[];
  budgets: { first_audio_p95_s: number; model_calls_per_learner_turn: number };
  /** Shared ingredients it is built from, pinned: `ING-005@1.0.0`. */
  ingredients?: string[];
  /** Its focus skills spelled out (the worker's catalog adds them). */
  focusSkills?: RoleplayLabFocusSkill[];
  /** Its test cases and latest results; null when the worker couldn't read them. */
  tests?: RoleplayLabTests | null;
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
  /** staff: played in the Lab tab. counselor: a released roleplay played from Learn. */
  audience?: "staff" | "counselor";
  /** The counselor's organization; null for a staff run. */
  organization?: { id: string; name: string } | null;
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
  /** Only staff runs, or only counselor runs (released roleplays). */
  audience?: "staff" | "counselor";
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
    getRoleplayLabRoleplays: builder.query<{ roleplays: RoleplayLabRoleplay[] }, void>({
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
    getRoleplayLabRuns: builder.query<RoleplayLabRunPage, RoleplayLabRunsFilter>({
      query: ({ code, mine, before, audience }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RUNS,
        method: HttpMethod.GET,
        params: {
          ...(code ? { code } : {}),
          ...(audience ? { audience } : {}),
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
  useGetRoleplayLabIngredientsQuery,
  useStartRoleplayLabSessionMutation,
  useGetRoleplayLabRunsQuery,
  useGetRoleplayLabRunQuery,
  useAddRoleplayLabFeedbackMutation,
  useAddRoleplayLabCommentMutation,
  useGetRoleplayLabAgentKeysQuery,
  useCreateRoleplayLabAgentKeyMutation,
  useRevokeRoleplayLabAgentKeyMutation,
} = roleplayLabApi;
