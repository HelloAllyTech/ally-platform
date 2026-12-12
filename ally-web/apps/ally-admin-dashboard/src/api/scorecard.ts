import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** A week's numbers (ally-be `checkup-stats.ts` `WeekStats`). */
export interface WeekStats {
  conversations: number;
  answers: number;
  answeredWithSource: number;
  declined: number;
  wrongDeclineSuspected: number;
  handedOver: number;
  crisis: number;
  thumbsUp: number;
  thumbsDown: number;
  answeredPct: number;
  thumbsUpPct: number | null;
}

export interface Scorecard {
  thisWeek: WeekStats;
  lastWeek: WeekStats;
  trend: { day: string; answeredPct: number | null }[];
  unanswered: { id: string; question: string; at: string }[];
  /** Booking steps that went wrong, last 7 days (Q3d): nothing to Answer. */
  bookingProblems?: { id: string; question: string; at: string }[];
  thumbsDown: {
    id: string;
    reason: "wrong_info" | "not_answered" | "other" | null;
    note: string | null;
    at: string;
    reply: string;
    question: string | null;
  }[];
  checkup: {
    passed: number;
    total: number;
    at: string | null;
    /** Q3-fast Part 3: above the publish gate, and how many need a fix (null: not worked out). */
    ready?: boolean | null;
    needFix?: number | null;
  } | null;
  /** SS1 S9: set only for a guided-session assistant while session results are on. */
  sessions?: true;
  /** Good Bots phase 2: what counts as a good conversation for it; absent from an older server. */
  measure?: SuccessMeasureView | null;
}

/** Good Bots phase 2: one week of the success measure (ally-be `MeasureWeek`). */
export interface MeasureWeek {
  /** What it counts; null when too few sessions to show any count. */
  count: number | null;
  /** What the rate is out of: conversations, or sessions started. */
  base: number;
  /** Per cent of `base`; null under 10. */
  rate: number | null;
}

/** ally-be `SuccessMeasureView`: the Scorecard's success measure. */
export interface SuccessMeasureView {
  measure: "answered" | "booked" | "session_finished";
  label: string;
  /** What counts, in one plain line. */
  counts: string;
  unit: string;
  /** Nothing is set: this is the suggestion, and why. */
  suggested: boolean;
  why: string | null;
  /** False when it can't be counted here (sessions aren't counted). */
  available: boolean;
  thisWeek: MeasureWeek;
  lastWeek: MeasureWeek;
  /** This week's rate minus last week's, in points; null unless both have one. */
  change: number | null;
  /** Too few this week to show a rate. */
  thin: boolean;
}

/** SS1 S9: a guided session's anonymous counts (ally-be `SessionResultsSummary`). */
export interface SessionResultsSummary {
  /** Fewer than 10 sessions: only `started` is set. */
  hidden: boolean;
  started: number;
  finished?: number;
  stopped?: number;
  askedHelp?: number;
  reached?: Record<string, number>;
  ratings?: { before: number | null; after: number | null; change: number | null; pairs: number };
  label: string;
}

/** ally-be `GET :id/scorecard/sessions`. */
export type SessionScorecard =
  | { available: false }
  | {
      available: true;
      title: string;
      steps: { id: string; label: string }[];
      results: SessionResultsSummary;
    };

/** A count the server lets the owner see: the number, or "fewer than 5" (D8). */
export type SafeCount = number | { lessThan: number };

export type OverviewRange = 7 | 30 | 90;

/** ally-be `GET :id/home/overview`: counts only, with groups under 5 already held back. */
export interface HomeOverview {
  range: OverviewRange;
  timeZone: string;
  from: string;
  to: string;
  conversations: SafeCount;
  people: SafeCount;
  days: { day: string; conversations: SafeCount; people: SafeCount }[];
  answered: { share: number | null; fewerThan5: boolean };
  handedToPerson: { count: SafeCount; medianWaitMinutes: number | null };
  ratings: { up: SafeCount; down: SafeCount };
  byChannel: { key: string; count: SafeCount }[];
  byLanguage: { key: string; count: SafeCount }[];
  topUnanswered: (
    | { kind: "question"; text: string; count: number }
    | { kind: "theme"; theme: string; count: SafeCount }
  )[];
}

/** The live scorecard on the Overview (chunk Q2a). */
export const scorecardApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getScorecard: builder.query<Scorecard, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.SCORECARD(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.SCORECARD],
    }),
    getSessionResults: builder.query<SessionScorecard, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.SCORECARD_SESSIONS(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.SCORECARD],
    }),
    getHomeOverview: builder.query<HomeOverview, { id: string; range: OverviewRange }>({
      query: ({ id, range }) => ({
        url: ApiEndpoints.CHATBOTS.HOME_OVERVIEW(id, range),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.SCORECARD],
    }),
    answerUnanswered: builder.mutation<
      { ok: true },
      { id: string; questionId: string; text: string; addToCheckup?: boolean }
    >({
      query: ({ id, questionId, text, addToCheckup }) => ({
        url: ApiEndpoints.CHATBOTS.SCORECARD_ANSWER(id, questionId),
        method: HttpMethod.POST,
        body: { text, ...(addToCheckup === false ? { addToCheckup } : {}) },
      }),
      invalidatesTags: [TAG_TYPES.SCORECARD],
    }),
    /** RX1 K9: "It shouldn't answer this": the question leaves the list, dismissed. */
    dismissUnanswered: builder.mutation<{ ok: true }, { id: string; questionId: string }>({
      query: ({ id, questionId }) => ({
        url: ApiEndpoints.CHATBOTS.SCORECARD_DISMISS(id, questionId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.SCORECARD],
    }),
    correctFeedback: builder.mutation<
      { ok: true },
      { id: string; feedbackId: string; text: string; addToCheckup?: boolean }
    >({
      query: ({ id, feedbackId, text, addToCheckup }) => ({
        url: ApiEndpoints.CHATBOTS.SCORECARD_CORRECT(id, feedbackId),
        method: HttpMethod.POST,
        body: { text, ...(addToCheckup === false ? { addToCheckup } : {}) },
      }),
      invalidatesTags: [TAG_TYPES.SCORECARD],
    }),
    markFeedbackFine: builder.mutation<{ ok: true }, { id: string; feedbackId: string }>({
      query: ({ id, feedbackId }) => ({
        url: ApiEndpoints.CHATBOTS.SCORECARD_FINE(id, feedbackId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.SCORECARD],
    }),
  }),
});

export const {
  useGetScorecardQuery,
  useGetSessionResultsQuery,
  useGetHomeOverviewQuery,
  useAnswerUnansweredMutation,
  useDismissUnansweredMutation,
  useCorrectFeedbackMutation,
  useMarkFeedbackFineMutation,
} = scorecardApi;
