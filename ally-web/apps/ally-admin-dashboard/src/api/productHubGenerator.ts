import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubOnePage } from "./productHubShelf";

/**
 * Chunk 13g: the Hub agent. Once a week it proposes Opportunities as draft PRDs with questions;
 * ally-be decides what it reads and writes everything (`ally-be src/product-hub/generator`).
 * Settings › Hub agent (off by default) and its runs are for people who edit Hub Settings; a
 * draft's questions wait on people who hold the Hub, then the draft goes to the product owners.
 */
export type HubAgentSource =
  | "notes"
  | "pm_agent"
  | "bug_hunter"
  | "ux_signals"
  | "issue_reports"
  | "web"
  /** Roadmap ideas nobody has started, read as their owner's notes. Off by default. */
  | "roadmap_ideas"
  /** Piece 7 (12-18): every source can start a theme; on by default. */
  | "strategy_questions"
  | "shipped"
  | "draft_answers"
  | "hub_questions"
  | "quality_judges"
  | "org_usage"
  | "ai_costs"
  | "unused_code"
  | "watch_list"
  | "analytics"
  | "codebase"
  /** 12-31: Ally's own guidance, read in a PRD session. */
  | "context_library";

export interface HubAgentSettings {
  enabled: boolean;
  /** 0 = Sunday … 6 = Saturday, India time. */
  weekday: number;
  hourIst: number;
  /** 12-23: on the other days, run when someone has written a note. */
  dailyNotes?: boolean;
  maxDrafts: number;
  /** 12-25: Opportunities a day, and questions per Opportunity (older ally-be: absent). */
  minPerDay?: number;
  maxPerDay?: number;
  questionsMin?: number;
  questionsMax?: number;
  /** 12-30: questions a day for whoever decides, from everyone together (older ally-be: absent). */
  questionsPerDay?: number;
  queueMax: number;
  monthlyUsd: number;
  /** 12-30: one monthly budget for every agent; 0 (or absent, older ally-be): each its own. */
  sharedMonthlyUsd?: number;
  evidenceMinSignals: number;
  evidenceMinPersonNotes: number;
  /** One draft in this many may try something new (0 = none). */
  explorationOneIn: number;
  questionDays: number;
  sources: Record<HubAgentSource, boolean>;
  /** What one run may spend: a quarter of the month. */
  runCapUsd?: number;
  /** Pieces 8-10 (12-18): weekly candidate cards; only 👍 ones are drafted. */
  candidateCards?: boolean;
  /** 12-24: the agent writes up its strongest ideas; off, product owners pick from cards first. */
  autoDraft?: boolean;
  /** 12-25: lessons and accepted examples are read when it writes (older ally-be: absent). */
  useLessons?: boolean;
  /** 12-30: it does the PM Agent's work, which then starts nothing (absent from an older ally-be). */
  runsPmJobs?: boolean;
  candidatesPerRun?: number;
  /** The split in percent; the three add up to 100. */
  bucketLane?: number;
  bucketEmerging?: number;
  bucketWildcard?: number;
  laneHypotheses?: boolean;
  promotionAccepts?: number;
  promotionSources?: number;
  strategyAskAgainWeeks?: number;
  laneSilentWeeks?: number;
  sourceWeights?: Partial<Record<HubAgentSource, number>>;
  themeBuckets?: Record<string, "lane" | "emerging" | "out">;
}

/** Pieces 8-9: a candidate card waiting on a product owner. */
export interface HubCandidate {
  id: string;
  title: string;
  problem: string;
  why: string;
  size: string;
  evidence: string;
  labels: string[];
  since: string;
  signals: {
    source: string;
    quote: string | null;
    authorName: string | null;
    seenAt: string | null;
  }[];
}

export interface HubCandidates {
  candidates: HubCandidate[];
  declineReasons: { key: string; label: string }[];
}

export type HubCandidateReaction = "up" | "down" | "later";

/** Piece 10: a suggestion from what the product owners decided, or a strategy question. */
export interface HubAgentProposal {
  id: string;
  kind: "bar" | "source_weight" | "theme_bucket" | "strategy";
  subject: string;
  payload: Record<string, unknown>;
  choices: HubAgentProposalChoice[];
  since: string;
}
export type HubAgentProposalChoice = "apply" | "dismiss" | "make_bet" | "not_strategy" | "not_yet";

/** 12-25: today against the daily least and most; `short` once the agent has done looking. */
export interface HubAgentToday {
  sent: number;
  min: number;
  max: number;
  short: "evidence" | "waiting_full" | "budget_spent" | "failed" | null;
  /** What it found and left out, the biggest group first. */
  leftOut: { kind: string; count: number }[];
  /** 12-25: ideas waiting for someone's answer, and ideas an answer ended (absent at zero). */
  asking?: number;
  stopped?: number;
}

export type HubAgentRunStatus = "running" | "finished" | "failed" | "skipped";

export interface HubAgentRun {
  id: string;
  trigger: "schedule" | "manual" | "candidate" | "new_notes" | "daily_min";
  requestedBy: { userId: number; name: string | null } | null;
  status: HubAgentRunStatus;
  stopReason: string | null;
  capUsd: number;
  spendUsd: number | null;
  maxDrafts: number;
  inputCounts: Record<string, number>;
  startedAt: string;
  finishedAt: string | null;
  /** In the list: how many drafts it wrote. */
  written?: number;
}

export type HubGeneratedDraftState =
  | "candidate"
  | "declined"
  | "later"
  | "lapsed"
  | "asking"
  | "with_owner"
  | "accepted"
  | "rejected"
  | "dropped"
  /** 12-25: held until a person answers its question. */
  | "waiting";

/** 12-25: what an idea in state `waiting` waits for. */
export interface HubWaitingFor {
  kind: "evidence" | "answer" | "source" | "goal" | "overlap";
  since: string;
  /** What the agent understood, shown when nothing is written yet. */
  understood: string | null;
  missing: string;
  /** Answers (criterion keys) that are not sure yet. */
  unsure: string[];
}

export type HubDoubtCheck = "overlap" | "non_goal" | "not_good" | "sources";

/** 12-25: something the agent learned about writing proposals (Settings › Agent). */
export interface HubAgentLesson {
  id: string;
  text: string;
  from: "rejected" | "declined" | "edited" | "answered" | "check";
  about: string | null;
  createdAt: string;
  /** How the proposals written with it did. Not from an older ally-be. */
  results?: HubProposalCounts & { waiting: number };
}

/** What product owners made of some proposals; the three never overlap. */
export interface HubProposalCounts {
  accepted: number;
  edited: number;
  rejected: number;
}

/** By the month of the decision (YYYY-MM), the oldest first. */
export interface HubProposalResults {
  months: ({ month: string } & HubProposalCounts)[];
  lessonsSince: string | null;
}

/** 12-25: a change the agent made to its lessons by itself. */
export interface HubAgentLessonChange {
  id: string;
  kind: "against" | "again" | "same" | "clash" | "newer" | "full";
  count: number;
  of: number;
  was: string[];
  /** Null: nothing stands there now. */
  now: string | null;
  at: string;
  canUndo: boolean;
}

export interface HubAgentLessons {
  lessons: HubAgentLesson[];
  changes?: HubAgentLessonChange[];
}

/** 12-25: how product owners decided proposals one check had doubted. */
export interface HubOverrule {
  check: HubDoubtCheck;
  accepted: number;
  rejected: number;
}

export interface HubAgentRunDetail extends HubAgentRun {
  report: {
    inputs?: Record<string, number>;
    watching?: { themeKey?: string; summary?: string; missing?: string }[];
    written?: { themeKey: string; draftId: string; title: string | null }[];
    dropped?: { themeKey: string; title?: string | null; reason: string; by: "agent" | "gate" }[];
    /** 12-25: ideas a person's answer ended. */
    stopped?: { draftId: string; title?: string | null; kind: string; code?: string | null }[];
    error?: string;
  } | null;
  drafts: {
    id: string;
    themeKey: string;
    title: string;
    summary: string;
    state: HubGeneratedDraftState;
    dropReason: string | null;
    signalMix: Record<string, number> | null;
    exploration: boolean;
    code: string | null;
  }[];
}

export interface HubAgentRuns {
  runs: HubAgentRun[];
  monthSpentUsd: number;
  monthlyUsd: number;
  /** 12-30: this month's money, agent by agent (absent from an older ally-be). */
  agents?: { hub: number; pm: number; strategy: number } | null;
  openDrafts: number;
  queueMax: number;
  running: boolean;
}

export interface HubDraftQuestionRow {
  draftId: string;
  draftTitle: string;
  summary: string;
  questionId: string;
  text: string;
  proposedAnswers: string[];
  why: "author" | "expertise" | "similar_work" | null;
  since: string;
}

export interface HubGeneratedDraft {
  id: string;
  /** Piece 12: a draft that answers the Opportunity case: its criteria and the type it picked. */
  case?: {
    criteria: { key: string; label: string; required: boolean }[];
    typeName: string | null;
  } | null;
  runId: string;
  title: string;
  summary: string;
  state: HubGeneratedDraftState;
  exploration: boolean;
  prd: Record<string, string>;
  claims: { section: string; text: string; signalRefs: string[] }[];
  /** Checks the agent's own review found not met, and what is missing. */
  notMet?: { key: string; why: string }[];
  /** 12-23: `remark` says how it doesn't fit the definitions in Settings, when it doesn't. */
  reviewer?: { remark?: string };
  /** 12-25 (older ally-be: absent). */
  waiting?: HubWaitingFor | null;
  doubts?: { check: HubDoubtCheck; text: string }[];
  /**
   * 12-23: the parts the product owner reads before deciding: who will be able to do what, what
   * Ally already has (each from the code or docs) and what is left out. Null on an older draft.
   */
  miniPrd?: {
    userStories: string[];
    existing: string[];
    notIncluded: string[];
  } | null;
  /** 12-29: the page read first, on a PRD built on a metric. Absent or null: an older one. */
  onePage?: HubOnePage | null;
  /** 12-29: the comment it was last sent back with. */
  sentBackWith?: string | null;
  /** 12-29: changes with every edit; sent back with an approval. */
  version?: string;
  canDecide?: boolean;
  signalMix: Record<string, number> | null;
  code: string | null;
  opportunityId: string | null;
  createdAt: string;
  withOwnerAt: string | null;
  decidedAt: string | null;
  /** The product owners' decision row while it waits on them. */
  waitingDecisionId: string | null;
  signals: {
    ref: string;
    source: string;
    sourceRef: string;
    noteId: string | null;
    seenAt: string | null;
    quote: string | null;
    note: { body: string | null; authorName: string | null } | null;
  }[];
  questions: {
    id: string;
    text: string;
    proposedAnswers: string[];
    status: "asked" | "answered" | "expired";
    answer: { text: string; userId: number; name: string | null; at: string } | null;
    askedAt: string;
    waitingOn: { userId: number; name: string | null }[];
    recipients: { userId: number; name: string | null; why: string }[];
    /** Waiting on me now. */
    mine: boolean;
    /** Piece 12: the Opportunity case criterion its answer would settle. */
    criterionKey?: string | null;
    /** 12-25: who had it before and did not know or answer, oldest first (older ally-be: absent). */
    askedBefore?: { userId: number; name: string | null; at: string }[];
  }[];
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubGeneratorApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    updateHubAgentSettings: builder.mutation<HubAgentSettings, Partial<HubAgentSettings>>({
      query: body => ({ url: P.SETTINGS_HUB_AGENT, method: HttpMethod.PATCH, body }),
      invalidatesTags: (_r, error) => (error ? [] : [TAG_TYPES.PRODUCT_HUB_SETTINGS, tag]),
    }),
    getHubAgentRuns: builder.query<HubAgentRuns, void>({
      query: () => ({ url: P.HUB_AGENT_RUNS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    /** Null for someone who is neither a product owner nor edits Hub Settings. */
    getHubAgentToday: builder.query<HubAgentToday | null, void>({
      query: () => ({ url: P.HUB_AGENT_TODAY, method: HttpMethod.GET }),
      providesTags: all,
    }),
    runHubAgentNow: builder.mutation<HubAgentRun | null, void>({
      query: () => ({ url: P.HUB_AGENT_RUNS, method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubAgentRun: builder.query<HubAgentRunDetail, string>({
      query: id => ({ url: P.HUB_AGENT_RUN(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubDraftQuestions: builder.query<HubDraftQuestionRow[], void>({
      query: () => ({ url: P.HUB_AGENT_QUESTIONS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubCandidates: builder.query<HubCandidates, void>({
      query: () => ({ url: P.HUB_AGENT_CANDIDATES, method: HttpMethod.GET }),
      providesTags: all,
    }),
    reactToHubCandidate: builder.mutation<
      {
        id: string;
        reaction: HubCandidateReaction;
        state: string;
        drafting: boolean;
        /** The drafts waiting on a person are at their limit (older ally-be: absent). */
        queueFull?: boolean;
      },
      { id: string; reaction: HubCandidateReaction; reason?: string; note?: string }
    >({
      query: ({ id, ...body }) => ({
        url: P.HUB_AGENT_CANDIDATE_REACTION(id),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubAgentProposals: builder.query<HubAgentProposal[], void>({
      query: () => ({ url: P.HUB_AGENT_PROPOSALS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    decideHubAgentProposal: builder.mutation<
      { id: string; status: string; filed?: boolean },
      { id: string; choice: HubAgentProposalChoice }
    >({
      query: ({ id, choice }) => ({
        url: P.HUB_AGENT_PROPOSAL(id),
        method: HttpMethod.POST,
        body: { choice },
      }),
      invalidatesTags: (_r, error) => (error ? [] : [tag, TAG_TYPES.PRODUCT_HUB_SETTINGS]),
    }),
    getHubDraftPassOptions: builder.query<{ userId: number; name: string | null }[], void>({
      query: () => ({ url: P.HUB_AGENT_PASS_OPTIONS, method: HttpMethod.GET }),
    }),
    getHubGeneratedDraft: builder.query<HubGeneratedDraft, string>({
      query: id => ({ url: P.HUB_AGENT_DRAFT(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    answerHubDraftQuestion: builder.mutation<
      { status: "answered"; sentToOwners: boolean },
      { draftId: string; questionId: string; chosen?: number | null; text?: string }
    >({
      query: ({ draftId, questionId, ...body }) => ({
        url: P.HUB_AGENT_DRAFT_QUESTION(draftId, questionId, "answer"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    passHubDraftQuestion: builder.mutation<
      { status: "passed" },
      { draftId: string; questionId: string; toUserId: number; note?: string }
    >({
      query: ({ draftId, questionId, ...body }) => ({
        url: P.HUB_AGENT_DRAFT_QUESTION(draftId, questionId, "pass"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    /** "I don't know": the next person is asked; null when nobody is left. */
    unsureHubDraftQuestion: builder.mutation<
      { passedTo: { userId: number; name: string | null } | null },
      { draftId: string; questionId: string }
    >({
      query: ({ draftId, questionId }) => ({
        url: P.HUB_AGENT_DRAFT_QUESTION(draftId, questionId, "unsure"),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubAgentLessons: builder.query<HubAgentLessons, void>({
      query: () => ({ url: P.HUB_AGENT_LESSONS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    restoreHubAgentLesson: builder.mutation<HubAgentLessons, string>({
      query: id => ({ url: P.HUB_AGENT_LESSON_RESTORE(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : [TAG_TYPES.PRODUCT_HUB_SETTINGS, tag]),
    }),
    removeHubAgentLesson: builder.mutation<HubAgentLessons, string>({
      query: id => ({ url: P.HUB_AGENT_LESSON_REMOVE(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : [TAG_TYPES.PRODUCT_HUB_SETTINGS, tag]),
    }),
    getHubAgentResults: builder.query<HubProposalResults, void>({
      query: () => ({ url: P.HUB_AGENT_RESULTS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubAgentOverrules: builder.query<{ overrules: HubOverrule[] }, void>({
      query: () => ({ url: P.HUB_AGENT_OVERRULES, method: HttpMethod.GET }),
      providesTags: all,
    }),
  }),
});

export const {
  useUpdateHubAgentSettingsMutation,
  useGetHubAgentRunsQuery,
  useGetHubAgentTodayQuery,
  useRunHubAgentNowMutation,
  useGetHubAgentRunQuery,
  useGetHubDraftQuestionsQuery,
  useGetHubDraftPassOptionsQuery,
  useGetHubCandidatesQuery,
  useReactToHubCandidateMutation,
  useGetHubAgentProposalsQuery,
  useDecideHubAgentProposalMutation,
  useGetHubGeneratedDraftQuery,
  useAnswerHubDraftQuestionMutation,
  usePassHubDraftQuestionMutation,
  useUnsureHubDraftQuestionMutation,
  useGetHubAgentLessonsQuery,
  useRemoveHubAgentLessonMutation,
  useRestoreHubAgentLessonMutation,
  useGetHubAgentResultsQuery,
  useGetHubAgentOverrulesQuery,
} = productHubGeneratorApi;
