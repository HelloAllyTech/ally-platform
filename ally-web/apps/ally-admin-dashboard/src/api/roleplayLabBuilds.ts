import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab's Build tab (ally-be `roleplay-lab/builds`, behind the `roleplay_lab` toggle;
 * 404 until ally-ai-learn's builder is switched on): a person chats with a coding agent that writes
 * the roleplay in its own copy of the service, kept in the database. Nothing goes live until a
 * reviewer approves it in the review queue (`roleplay-lab/reviews`).
 */

export interface BuildToolLine {
  tool: string;
  status: string;
  text: string;
}

export interface BuildTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  tools: BuildToolLine[];
  error: string | null;
  at: number | null;
  cost: number | null;
  /** A message the Lab sent the builder (a restart, a loop stopped, a review
   * sent back), shown as a short note instead of as the person's words. */
  lab?: {
    kind: "resumed" | "halted" | "sent_back" | "budget" | "reopened";
    text: string;
  } | null;
}

export interface BuildVerify {
  status?: "none" | "running" | "done";
  ok?: boolean;
  markdown?: string;
  code?: string;
  package?: string;
}

/** Where one plain step of a build stands, for the person who asked for it. */
export type BuildStepState = "done" | "active" | "waiting" | "failed" | "todo";

export interface BuildStep {
  key: "brief" | "write" | "test" | "check";
  state: BuildStepState;
  /** The test step's situations: how many, how many ran, how many passed, and which failed. */
  detail?: {
    total: number;
    ran: number;
    passed: number;
    failing?: FailingSituation[];
    /** The test run in progress, or just finished, call by call. */
    live?: LiveTestRun;
  };
}

/** One case in a test run in progress. */
export interface LiveTestCase {
  id: string;
  title: string | null;
  /** Its runs so far, in order: "p" passed, "f" failed. */
  marks: string;
  /** Runs playing right now. */
  running: number;
  /** Runs not played: the case was already decided. */
  skipped: number;
  needed: number;
  passed: boolean;
  /** It can no longer pass. */
  failed: boolean;
}

/** A test run in progress (or just finished), as the builder's runner writes it. */
export interface LiveTestRun {
  finished: boolean;
  calls: number;
  played: number;
  skipped: number;
  playing: number;
  runs: number;
  /** The round being played (1..runs); null when every case is decided. */
  round: number | null;
  /** About how long the run has left, in seconds; null until it can tell. */
  etaS: number | null;
  startedAt: number | null;
  cases: LiveTestCase[];
}

export interface FailingSituation {
  id: string;
  title: string | null;
  passes: number | null;
  runs: number | null;
  needed: number | null;
}

/** What the agent is doing right now, read from its tool calls, never from what it says. */
export type BuildActivityKind =
  | "reading"
  | "writing"
  | "fixing"
  | "tests"
  | "tidy"
  | "precheck"
  | "cases"
  | "retest"
  | "check"
  | "thinking";

export interface BuildActivity {
  now: BuildActivityKind;
  /** The situations it is re-running (retest only). */
  cases: { id: string; title: string | null }[];
  /** When this stretch of work started (ms since the epoch). */
  sinceMs: number | null;
  /** It seems to be going in circles. */
  stuck:
    | { kind: "retest"; id: string; title: string | null; times: number }
    | { kind: "tidy"; times: number }
    | { kind: "quiet"; minutes: number }
    | null;
}

/** A build's progress in plain steps, read from its files, never from what the agent says. */
export interface BuildProgress {
  steps: BuildStep[];
  /** The roleplay's title, once written. */
  title: string | null;
  /** What the agent's command in flight is doing. */
  doing: "cases" | "precheck" | "check" | null;
  /** What the agent is doing right now; null while it is idle. */
  activity?: BuildActivity | null;
  readyToPublish: boolean;
}

/** The roleplay as the builder has written it so far (read from its own code, read-only). */
export interface BuildPreview {
  /** The fingerprint of the roleplay's files; null before it is written. */
  sha: string | null;
  code?: string;
  package?: string;
  version?: string;
  title?: string;
  summary?: string;
  brief?: string | null;
  languages?: string[];
  /** A data URL, or null without one. */
  portrait?: string | null;
  /** The persona: who they are and how they speak. */
  story?: string | null;
  focusSkills?: { code: string; name: string; definition: string }[];
  /** What they keep back, in the order it opens. */
  secrets?: { title: string; unlocksAt: number; content: string }[];
  twists?: { title: string; thought: string; afterTurn: number; atStage: string | null }[];
  cast?: { name: string; role: string }[];
  tests?: {
    id: string;
    title: string;
    standard: boolean;
    safety: boolean;
    result: { runs: number; passes: number; passed: boolean } | null;
  }[];
  /** The results are for the code as it is now. */
  testsCurrent?: boolean;
  /** What could not be read, in plain words. */
  problems?: string[];
  /** The builder is mid-edit: this is the last reading that loaded. */
  stale?: boolean;
}

/** Where a build stands, as ally-be labels it for the Build tab's list. */
export type RoleplayLabBuildLabel =
  | "not_started"
  | "building"
  | "waiting"
  | "ready"
  | "in_review"
  | "sent_back"
  | "published";

export interface RoleplayLabBuildSummary {
  id: string;
  title: string;
  createdBy: string;
  createdAt: string;
  roleplay: { code: string; package: string } | null;
  /** The code kept for this build alone, given when it started. */
  code: string | null;
  /** Why the roleplay's code would clash with another, in plain words. */
  codeProblem: string | null;
  verify?: BuildVerify;
  running?: boolean;
  /** Being written, waiting for review (chat closed), or published (then read-only). */
  status?: "open" | "in_review" | "published";
  /** Its latest review: waiting, approved, or sent back with a reason. */
  review?: BuildReviewNote | null;
  /** Its label in the list; null when only the builder could tell and it didn't answer. */
  label?: RoleplayLabBuildLabel | null;
  /** The agent's model, e.g. `google/gemini-3.1-pro-preview-customtools`. */
  model?: string;
}

export interface RoleplayLabBuild extends RoleplayLabBuildSummary {
  busy: boolean;
  /** The builder stopped part-way (its service restarted); a message resumes it. */
  interrupted?: boolean;
  turns: BuildTurn[];
  costUsd: number;
  files: { status: string; path: string }[];
  /** The builder service could not be reached: this is the copy kept in the database. */
  offline?: boolean;
  /** Plain steps; missing while the builder service is offline. */
  progress?: BuildProgress;
  /** Changes whenever the roleplay's files do: the preview is read again then. */
  previewSha?: string | null;
}

export interface BuildReviewNote {
  id: string;
  status: ReviewStatus;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
}

export type ReviewStatus = "waiting" | "approved" | "rejected";

export interface SubmittedBuild {
  reviewId: string;
  code: string;
  roleplayId: string;
}

export interface ReviewLine {
  speaker: "counselor" | "character";
  text: string;
}

/** A roleplay in the review queue, as the list shows it. */
export interface RoleplayLabReviewSummary {
  id: string;
  buildId: string;
  roleplayId: string;
  code: string;
  title: string;
  status: ReviewStatus;
  costUsd: number;
  submittedBy: string;
  submittedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  bundleVersion: number | null;
  tests: { passed: number; total: number; failing: string[] } | null;
  scorecard: { passed: boolean; gap: number; gapNeeded: number } | null;
}

/** A roleplay in the review queue, with what the reviewer reads before deciding. */
export interface RoleplayLabReviewDetail extends RoleplayLabReviewSummary {
  /** A data URL, or null without one. */
  portrait: string | null;
  checkReport: string | null;
  persona: string | null;
  cases: {
    id: string;
    title: string | null;
    passes: number;
    runs: number;
    needed: number;
    passed: boolean;
    failures: string[];
    lines: ReviewLine[];
  }[];
  players: {
    player: string;
    name: string;
    role: string;
    average: number;
    example: { score: number; lines: ReviewLine[] } | null;
  }[];
}

const REVIEWS = "/v1/roleplay-lab/reviews";

const BUILDS = "/v1/roleplay-lab/builds";

export const roleplayLabBuildsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabBuilds: builder.query<
      // builderOn: null when the builder did not answer in time (restarting).
      { builds: RoleplayLabBuildSummary[]; builderOn?: boolean | null },
      void
    >({
      query: () => ({ url: BUILDS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    getRoleplayLabBuild: builder.query<RoleplayLabBuild, string>({
      query: id => ({ url: `${BUILDS}/${id}`, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    /** `sha` only keys the cache: the preview is fetched again when the roleplay changes. */
    getRoleplayLabBuildPreview: builder.query<BuildPreview, { id: string; sha: string }>({
      query: ({ id }) => ({ url: `${BUILDS}/${id}/preview`, method: HttpMethod.GET }),
    }),
    createRoleplayLabBuild: builder.mutation<RoleplayLabBuildSummary, { title: string }>({
      query: body => ({ url: BUILDS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    /** One-click replies to the builder's last message (`turn`), while it waits for the trainer. */
    getRoleplayLabBuildSuggestions: builder.query<
      { turn: string | null; replies: string[] },
      { id: string; turn: string }
    >({
      query: ({ id, turn }) => ({
        url: `${BUILDS}/${id}/suggestions`,
        method: HttpMethod.GET,
        params: { turn },
      }),
    }),
    /** A brief for the builder, written from a trainer's rough idea; nothing is built. */
    writeRoleplayLabBrief: builder.mutation<{ title: string; brief: string }, { idea: string }>({
      query: body => ({ url: `${BUILDS}/brief`, method: HttpMethod.POST, body }),
    }),
    sayToRoleplayLabBuild: builder.mutation<{ sent: boolean }, { id: string; text: string }>({
      query: ({ id, text }) => ({
        url: `${BUILDS}/${id}/messages`,
        method: HttpMethod.POST,
        body: { text },
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    abortRoleplayLabBuild: builder.mutation<{ aborted: boolean }, string>({
      query: id => ({ url: `${BUILDS}/${id}/abort`, method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    verifyRoleplayLabBuild: builder.mutation<BuildVerify, string>({
      query: id => ({ url: `${BUILDS}/${id}/verify`, method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    submitRoleplayLabBuild: builder.mutation<SubmittedBuild, string>({
      query: id => ({ url: `${BUILDS}/${id}/review`, method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    getRoleplayLabReviews: builder.query<
      { waiting: RoleplayLabReviewSummary[]; decided: RoleplayLabReviewSummary[] },
      void
    >({
      query: () => ({ url: REVIEWS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    getRoleplayLabReview: builder.query<RoleplayLabReviewDetail, string>({
      query: id => ({ url: `${REVIEWS}/${id}`, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
    approveRoleplayLabReview: builder.mutation<
      { roleplayId: string; code: string; version: number },
      string
    >({
      query: id => ({ url: `${REVIEWS}/${id}/approve`, method: HttpMethod.POST }),
      // An approved roleplay joins the Lab's roleplays and its releases.
      invalidatesTags: [
        TAG_TYPES.ROLEPLAY_LAB_BUILDS,
        TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS,
        TAG_TYPES.ROLEPLAY_LAB_RELEASES,
      ],
    }),
    rejectRoleplayLabReview: builder.mutation<
      { messageSent: boolean; failure: string | null },
      { id: string; reason: string; kind: string }
    >({
      query: ({ id, reason, kind }) => ({
        url: `${REVIEWS}/${id}/reject`,
        method: HttpMethod.POST,
        body: { reason, kind },
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_BUILDS],
    }),
  }),
});

export const {
  useGetRoleplayLabBuildsQuery,
  useGetRoleplayLabBuildQuery,
  useGetRoleplayLabBuildPreviewQuery,
  useGetRoleplayLabBuildSuggestionsQuery,
  useCreateRoleplayLabBuildMutation,
  useSayToRoleplayLabBuildMutation,
  useWriteRoleplayLabBriefMutation,
  useAbortRoleplayLabBuildMutation,
  useVerifyRoleplayLabBuildMutation,
  useSubmitRoleplayLabBuildMutation,
  useGetRoleplayLabReviewsQuery,
  useGetRoleplayLabReviewQuery,
  useApproveRoleplayLabReviewMutation,
  useRejectRoleplayLabReviewMutation,
} = roleplayLabBuildsApi;
