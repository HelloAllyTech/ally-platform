import { useCallback } from "react";

import { useDispatch } from "react-redux";

import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The agents' interviews on an idea's pieces: the Opportunity case (chunk 06), then Strategy fit
 * and the PRD (chunk 09), one piece at a time in one conversation (CHUNK-06/09-NOTES.md). ally-be `src/product-hub/interview`, `/v1/product-hub/ideas/:id/interview*`.
 * Owner only, behind the per-user `product_hub` toggle. One card waits at a time; answering, Not
 * sure or Skip starts a quick pass that grades and asks the next card in the background, so the
 * view says `working` until it has.
 *
 * Shares the ideas' cache tag: an answer can lock the case, which changes the pieces and My ideas.
 */

export type HubQuestionStatus =
  | "asked"
  | "passed"
  | "answered"
  | "not_sure"
  | "skipped"
  | "withdrawn";

export interface HubQuestionCard {
  id: string;
  text: string;
  why: string;
  /** What research already found, when the card asks the owner to confirm it. */
  researchNote: string | null;
  /** 12-23: found after the card was asked: a suggestion beside it (older ally-be: absent). */
  found?: { text: string; sourceLabel: string } | null;
  format: string;
  /**
   * Proposed answers; the owner can always write their own words instead. Chunk 10q: Builder's
   * `ask_admin` option shape (label, description), exactly one `recommended` with its reason and
   * source chips; `consequence` is kept for cards drafted before 10q.
   */
  options: HubCardOption[];
  /** Chunk 10q: several may be picked (older ally-be: absent). */
  multi?: boolean;
  /** Chunk 10q: where a confirm card's statement came from ("Analytics", "Your answer"). */
  sources?: string[];
  /** Chunk 10q: why the card proposes nothing, when it can't. */
  noOptionsReason?: string | null;
  /** Chunk 10q: how it was answered: an option as proposed, a confirm, or own words. */
  answerVia?: HubAnswerVia | null;
  checks: { key: string; label: string }[];
  status: HubQuestionStatus;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
  /** Chunk 07: who answered, when it wasn't the owner (a card passed to them). */
  answeredBy?: { userId: number; name: string | null } | null;
  /** Chunk 09: the piece the card serves (older ally-be: absent). */
  piece?: string | null;
  /** Board J: the pass that asked it, so a sent round can be grouped (older ally-be: absent). */
  runId?: string | null;
}

export interface HubCardOption {
  label: string;
  description?: string;
  consequence?: string;
  recommended?: boolean;
  reason?: string;
  sources?: string[];
}

export type HubAnswerVia = "option" | "confirm" | "own_words" | "mixed";

/** Chunk 10q: one check on the rail, each asked once (a linked twin folds into it: `also`). */
export interface HubCheckRow {
  pieceId: string;
  piece: string;
  key: string;
  label: string;
  also: string | null;
  status: "settled" | "confirm" | "needs_you" | "open" | "partly";
  quote: string | null;
  chips: string[];
  canReopen: boolean;
}

export interface HubChecksRail {
  rows: HubCheckRow[];
  settled: number;
  total: number;
  toConfirm: number;
  needYou: number;
}

/** Chunk 10q: the interview's measure for this idea. */
export interface HubInterviewMetrics {
  questionsAsked: number;
  answered: number;
  oneTap: number;
  oneTapShare: number | null;
  withOptionsShare: number | null;
  settledByResearch: number;
  answeringMs: number;
}

/** One answer of a round: what was sent, how, and how long it took. */
export interface HubRoundAnswer {
  questionId: string;
  answer: string;
  via?: HubAnswerVia;
  ms?: number;
}

/** A card out with someone (chunk 07), or sent all the way back to the owner. */
export interface HubPassedCard extends HubQuestionCard {
  holder: { userId: number | null; name: string | null };
  heldSince: string | null;
  sentBack: boolean;
}

/** Chunk 09: a piece the agents interview, in turn order. */
export interface HubInterviewPiece {
  id: string;
  key: string;
  name: string;
  state: "open" | "locked";
  checks: number;
  met: number;
  /** Whether the idea's type needs it (null: not known yet). Older ally-be: absent. */
  needed?: boolean | null;
  /**
   * now: the page is about it; waiting: every open check is with someone else; not_needed: the
   * idea's type doesn't need it, so it is never next.
   */
  status: "locked" | "now" | "waiting" | "next" | "later" | "not_needed";
}

/** An "outside the strategy bets" answer the Hub product owner decides, and how it stands. */
export interface HubBetDecision {
  id: string;
  piece: string | null;
  check: string;
  criterionKey: string;
  /** open: waiting on the product owner; the check is held meanwhile. */
  status: "open" | "accepted" | "declined" | "withdrawn";
  decider: string | null;
  /** Older ally-be: absent. */
  deciderUserId?: number | null;
  decidedBy: string | null;
  reason: string;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** Chunk 09: a Strategy fit conflict sent to the strategy owner, and how it stands. */
export interface HubStrategyConflict {
  id: string;
  piece: string | null;
  check: string;
  criterionKey: string;
  statement: string;
  section: string | null;
  reason: string;
  /** not_filed: no strategy owner with the Hub on; the check still waits. */
  status: "open" | "not_filed" | "answered" | "not_sure" | "skipped" | "withdrawn";
  strategyOwner: string | null;
  /** Older ally-be: absent. */
  strategyOwnerUserId?: number | null;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
}

/** Board I: one research step, as a plain line ("Searched the Roadmap" · "1 similar idea (OPP-0038)"). */
export interface HubResearchLine {
  id: string;
  status: "running" | "done" | "failed";
  label: string;
  detail: string | null;
  /** False for "Noted what it found": not counted as a source looked at. */
  source: boolean;
}

/** Board I: what research looked at, live while the run works, else the latest run's trail. */
export interface HubResearchSteps {
  runId: string;
  running: boolean;
  /** Seconds since the run started, as of the answer (the page counts on from there). */
  elapsedSec: number;
  lines: HubResearchLine[];
}

export interface HubInterview {
  ideaId: string;
  ideaState: string;
  /**
   * Chunk 10s: every needed piece is locked and the idea waits for its owner to make it an
   * Opportunity. Absent from an older ally-be (which made it one by itself).
   */
  opportunityReady?: boolean;
  /** Chunk 10s: the reader is the idea's owner, who may accept. */
  canAcceptOpportunity?: boolean;
  /** Revamp R6: the reader owns the idea and may answer; anyone else with the Hub reads. */
  mine?: boolean;
  piece: {
    id: string;
    key?: string;
    name: string;
    state: "open" | "locked";
    checks: number;
    met: number;
  } | null;
  /** Chunk 09 (older ally-be: absent). */
  pieces?: HubInterviewPiece[];
  conflicts?: HubStrategyConflict[];
  /** Older ally-be: absent. */
  betDecisions?: HubBetDecision[];
  /**
   * 12-22: the person is asked only who, the pain or gain, and why (`clear` of `total`); the agent
   * writes the rest. Null: every check is asked (older ally-be: absent).
   */
  short?: { clear: number; total: number } | null;
  waitingFor: "start" | "type" | null;
  working: boolean;
  /** 12-23: a question waits while the Hub still looks things up (older ally-be: absent). */
  stillLooking?: boolean;
  /** Board I (older ally-be, or no run with steps: absent or null). */
  researchSteps?: HubResearchSteps | null;
  lastRun: {
    pass: "fast" | "deep";
    status: "running" | "finished" | "budget_spent" | "failed";
    error: string | null;
    outcome: Record<string, unknown> | null;
    finishedAt: string | null;
  } | null;
  /** `passFirst`: this check was asked before; offer passing it to someone who knows (07). */
  current: (HubQuestionCard & { passFirst?: boolean }) | null;
  /** Chunk 10q: every card of the round waiting; `current` is its first (older ally-be: absent). */
  batch?: HubQuestionCard[];
  /** Chunk 10q: the checks, each once, with how they stand. */
  checks?: HubChecksRail;
  metrics?: HubInterviewMetrics;
  /** Chunk 07 (older ally-be: absent). */
  passed?: HubPassedCard[];
  /** Checks asked twice that wait for someone who knows (07). */
  stuck?: { key: string; label: string; questionId: string; text: string }[];
  history: HubQuestionCard[];
  research: {
    piece?: string | null;
    criterionKey: string;
    check: string;
    text: string;
    sourceLabel: string;
    sourceRef: string | null;
    outcome: "answered" | "partly";
    /** Chunk 10q: 0–1. */
    confidence?: number;
  }[];
}

/** Chunk 10s: what accepting answers with. */
export interface HubAcceptedOpportunity {
  code: string;
  /** False: it already was one. */
  created: boolean;
  /** No leader yet, and the owner chooses it. */
  ownerChoosesLeader: boolean;
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);

/**
 * Answer, Not sure and Skip answer with the interview as it now stands: put it on screen at once,
 * so the card that was answered is gone before the refetch, and a second click can't answer it
 * again (audit 12-10 #21).
 */
const showView = async (
  ideaId: string,
  {
    dispatch,
    queryFulfilled,
  }: {
    dispatch: (action: unknown) => unknown;
    queryFulfilled: Promise<{ data: HubInterview }>;
  },
) => {
  try {
    const { data } = await queryFulfilled;
    if (data?.ideaId)
      dispatch(productHubInterviewApi.util.upsertQueryData("getHubInterview", ideaId, data));
  } catch {
    // The caller's toast says it didn't go through.
  }
};
const q = ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW_QUESTION;

/**
 * Whether a fresh read of the interview shows a pass that just finished, or the idea changing
 * state (In interview → Opportunity, or back). Either can change the idea itself: its Opportunity,
 * its pieces, My ideas. Only the interview is polled while a pass runs, so its answer is the one
 * place that sees this; nothing else would re-read the idea, and the page kept showing it without
 * its Opportunity until a reload.
 */
export const interviewSettled = (
  prev: Pick<HubInterview, "working" | "ideaState"> | undefined,
  next: Pick<HubInterview, "working" | "ideaState">,
) => !!prev && ((prev.working && !next.working) || prev.ideaState !== next.ideaState);

export const productHubInterviewApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubInterview: builder.query<HubInterview, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(id), method: HttpMethod.GET }),
      providesTags: all,
      async onQueryStarted(id, { dispatch, getState, queryFulfilled }) {
        const prev = productHubInterviewApi.endpoints.getHubInterview.select(id)(
          getState() as never,
        ).data;
        try {
          const { data } = await queryFulfilled;
          // Re-read the idea (and its Opportunity) once, as the pass settles.
          if (interviewSettled(prev, data)) dispatch(baseAPI.util.invalidateTags(all));
        } catch {
          // The query's own error state shows the failure.
        }
      },
    }),
    startHubInterview: builder.mutation<HubInterview, string>({
      query: id => ({
        url: `${ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(id)}/start`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    answerHubQuestion: builder.mutation<
      HubInterview,
      { ideaId: string; questionId: string; answer: string; via?: HubAnswerVia; ms?: number }
    >({
      query: ({ ideaId, questionId, answer, via, ms }) => ({
        url: q(ideaId, questionId, "answer"),
        method: HttpMethod.POST,
        body: { answer, ...(via ? { via } : {}), ...(ms != null ? { ms } : {}) },
      }),
      onQueryStarted: ({ ideaId }, api) => showView(ideaId, api),
      invalidatesTags: onSuccess,
    }),
    notSureHubQuestion: builder.mutation<
      HubInterview,
      { ideaId: string; questionId: string; note?: string }
    >({
      query: ({ ideaId, questionId, note }) => ({
        url: q(ideaId, questionId, "not-sure"),
        method: HttpMethod.POST,
        body: note ? { note } : {},
      }),
      onQueryStarted: ({ ideaId }, api) => showView(ideaId, api),
      invalidatesTags: onSuccess,
    }),
    skipHubQuestion: builder.mutation<HubInterview, { ideaId: string; questionId: string }>({
      query: ({ ideaId, questionId }) => ({
        url: q(ideaId, questionId, "skip"),
        method: HttpMethod.POST,
      }),
      onQueryStarted: ({ ideaId }, api) => showView(ideaId, api),
      invalidatesTags: onSuccess,
    }),
    /** Chunk 10q, "Send N answers": the whole round at once; one pass grades it. */
    answerHubRound: builder.mutation<HubInterview, { ideaId: string; answers: HubRoundAnswer[] }>({
      query: ({ ideaId, answers }) => ({
        url: `${ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(ideaId)}/answers`,
        method: HttpMethod.POST,
        body: { answers },
      }),
      onQueryStarted: ({ ideaId }, api) => showView(ideaId, api),
      invalidatesTags: onSuccess,
    }),
    /** Chunk 10q, "Not quite": send a worked-out check back to be asked. */
    notQuiteHubCheck: builder.mutation<
      HubInterview,
      { ideaId: string; ideaPieceId: string; criterionKey: string }
    >({
      query: ({ ideaId, ideaPieceId, criterionKey }) => ({
        url: `${ApiEndpoints.PRODUCT_HUB.IDEA_INTERVIEW(ideaId)}/checks/not-quite`,
        method: HttpMethod.POST,
        body: { ideaPieceId, criterionKey },
      }),
      onQueryStarted: ({ ideaId }, api) => showView(ideaId, api),
      invalidatesTags: onSuccess,
    }),
    /**
     * Chunk 10s: the idea's owner accepts in the chat; the idea becomes an Opportunity (409 when a
     * piece changed meanwhile; already one: its code).
     */
    acceptHubOpportunity: builder.mutation<HubAcceptedOpportunity, string>({
      query: id => ({
        url: `${ApiEndpoints.PRODUCT_HUB.IDEA(id)}/opportunity`,
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    /**
     * Chunk 10m, "Answer it myself": take back a check asked twice that still waits, so the
     * interview asks it again and the owner answers it in the chat.
     */
    takeBackHubQuestion: builder.mutation<
      HubInterview,
      { ideaId: string; questionId: string; criterionKey: string }
    >({
      query: ({ ideaId, questionId, criterionKey }) => ({
        url: q(ideaId, questionId, "take-back"),
        method: HttpMethod.POST,
        body: { criterionKey },
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetHubInterviewQuery,
  useStartHubInterviewMutation,
  useAnswerHubQuestionMutation,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
  useTakeBackHubQuestionMutation,
  useAnswerHubRoundMutation,
  useNotQuiteHubCheckMutation,
  useAcceptHubOpportunityMutation,
} = productHubInterviewApi;

/**
 * Re-read the idea and everything that hangs off it (its interview, its Opportunity), for the
 * short wait while a finished interview turns it into an Opportunity.
 */
export const useRefreshHubIdea = () => {
  const dispatch = useDispatch();
  return useCallback(() => {
    dispatch(baseAPI.util.invalidateTags(all));
  }, [dispatch]);
};
