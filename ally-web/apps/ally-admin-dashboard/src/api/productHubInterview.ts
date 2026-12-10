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
  format: string;
  /** Quick picks; the owner can always write their own words instead. */
  options: { label: string; consequence?: string }[];
  checks: { key: string; label: string }[];
  status: HubQuestionStatus;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
  /** Chunk 07: who answered, when it wasn't the owner (a card passed to them). */
  answeredBy?: { userId: number; name: string | null } | null;
  /** Chunk 09: the piece the card serves (older ally-be: absent). */
  piece?: string | null;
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

export interface HubInterview {
  ideaId: string;
  ideaState: string;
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
  waitingFor: "start" | "type" | null;
  working: boolean;
  lastRun: {
    pass: "fast" | "deep";
    status: "running" | "finished" | "budget_spent" | "failed";
    error: string | null;
    outcome: Record<string, unknown> | null;
    finishedAt: string | null;
  } | null;
  /** `passFirst`: this check was asked before; offer passing it to someone who knows (07). */
  current: (HubQuestionCard & { passFirst?: boolean }) | null;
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
  }[];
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
      { ideaId: string; questionId: string; answer: string }
    >({
      query: ({ ideaId, questionId, answer }) => ({
        url: q(ideaId, questionId, "answer"),
        method: HttpMethod.POST,
        body: { answer },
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
