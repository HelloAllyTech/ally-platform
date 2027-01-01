import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * 12-29: the shelf of one-page PRDs, each a bet on one metric, and the metrics themselves
 * (ally-be `src/product-hub/shelf`). The shelf's own read and its decisions are in
 * `productHubOwnerDecisions`, with everything else a product owner decides.
 */
export interface HubShelfMetric {
  id: string;
  name: string;
  unit: string;
  /** Which way is better. */
  direction: "up" | "down";
  how: string;
  /** Null: nobody has measured it yet. */
  value: number | null;
  /** YYYY-MM-DD. */
  measuredOn: string | null;
}

/** The number the work itself moves, which its bet is judged on. */
export interface HubDirectResult {
  what: string;
  unit: string;
  better: "up" | "down";
  /** Null: nobody has counted it yet, and `collect` says how we will. */
  from: number | null;
  to: number | null;
  /** The ref of the signal that says `from`. */
  sourceRef?: string;
  collect: string;
}

export interface HubBet {
  build: string;
  who: string;
  metricId: string;
  from: number | null;
  to: number | null;
  /** YYYY-MM-DD. */
  by: string;
  because: string;
  becauseRefs: string[];
  /** How we get a first value, when the metric has none. */
  collect: string;
  /** 12-30: absent on a person's PRD and on older ones, which promise the metric's own number. */
  result?: HubDirectResult;
}

export type HubEffortSize = "small" | "medium" | "large";
export type HubCheckKind = "ab_test" | "before_after";

export interface HubOnePage {
  bet: HubBet;
  objection: { text: string; answer: string };
  effort: { size: HubEffortSize; why: string };
  sees: string[];
  check: { kind: HubCheckKind; why: string; how: string };
  critic: {
    model: string;
    believable: string;
    objectionAnswered: string;
    notBuilt: string;
    checkable: string;
    /** What it still wanted better after the one rewrite. Absent on an older page. */
    open?: string[];
    /** It doubts the bet itself. Absent on an older page. */
    doubted?: boolean;
  } | null;
  /** The metric as it stood when the bet was written. */
  metric: HubShelfMetric;
}

/** 01-01: the strategy, the goals and the work the Hub agent goes by now (Strategy › Plan). */
export interface HubPlan {
  at: string;
  challenge: string;
  approach: string;
  limits: string[];
  goals: {
    id: string;
    name: string;
    unit: string;
    /** Null: nobody has measured it yet. */
    value: number | null;
    measuredOn: string | null;
    why: string;
  }[];
  /** How the work fits together. */
  together: string;
  work: {
    id: string;
    title: string;
    goalId: string | null;
    why: string;
    stage: "next" | "working" | "proposed" | "yes" | "ended";
  }[];
  tasks: { what: string; why: string }[];
  learned: { what: string; suggest: string }[];
  conflicts: { question: string; reading: string }[];
}

/** What fills the next free place. */
export type HubShelfNext =
  | "full"
  | "off"
  | "writing"
  | "looking"
  | "soon"
  | "day_done"
  | "budget_spent";

/** What takes an approved PRD back to the product owner. */
export type HubBetPart = "who" | "goal" | "metric" | "size";

/** The bet's parts that a change can touch, as they were or as they would be. */
export interface HubBetSide {
  bet: HubBet;
  metric: HubShelfMetric;
  effort: HubEffortSize;
}

export type HubShelfItem =
  | (HubBetSide & {
      /** 12-30: a change to an approved PRD, decided on its card. */
      kind: "change";
      /** The change itself. */
      decisionId: string;
      code: string;
      title: string;
      from: string | null;
      since: string;
      why: string;
      changed: HubBetPart[];
      before: HubBetSide;
      check: HubCheckKind;
    })
  | {
      kind: "person";
      decisionId: string;
      ideaId: string;
      title: string;
      summary: string | null;
      from: string | null;
      since: string;
      /** Absent on one sent before there was a metric. */
      bet?: HubBet;
      metric?: HubShelfMetric;
      effort?: HubEffortSize;
      check?: HubCheckKind;
    }
  | {
      kind: "agent";
      decisionId: string;
      draftId: string;
      title: string;
      summary: string;
      bet: HubBet;
      metric: HubShelfMetric;
      effort: HubEffortSize;
      check: HubCheckKind;
      since: string;
      /** What the critic doubts most. Absent from an older ally-be. */
      doubt?: string | null;
      /** False: doubted, or a question about it is open. Absent from an older ally-be. */
      ready?: boolean;
      openQuestions?: number;
      sentBackWith: string | null;
      /** Changes with every edit. Absent from an older ally-be. */
      version?: string;
    };

export interface HubShelf {
  /** False until there is a metric: the Hub then works the way it did before. */
  on: boolean;
  canDecide: boolean;
  places: number;
  items: HubShelfItem[];
  next: HubShelfNext | null;
  /** 12-30: how PRDs have done. Absent from an older ally-be. */
  record?: {
    approved: number;
    decided: number;
    judged: number;
    paidOff: number;
    cantTell: number;
  } | null;
  /** Sent back and not on the shelf again: it failed the checks, or waits for an answer first. */
  fellOut: {
    id: string;
    title: string;
    reason: string | null;
    comment: string;
    at: string;
    waiting?: boolean;
  }[];
}

export interface HubMiniPrd {
  userStories: string[];
  existing: string[];
  notIncluded: string[];
}

export interface HubPageCheck {
  key: "believable" | "objection_answered" | "not_built" | "checkable";
  /** Empty: the critic did not say. */
  answer: "yes" | "fix" | "no" | "";
  evidence: string;
}

/** 12-29: the one page of a person's own PRD, and what the checks say of it. */
export interface HubIdeaPage {
  state: "preparing" | "working" | "ready" | "failed" | "no_budget" | "day_done";
  id: string | null;
  onePage: HubOnePage | null;
  miniPrd: HubMiniPrd | null;
  passed: boolean;
  /** What is wrong with the page itself, before the critic reads it. */
  fault: string | null;
  /** The "won't do" statement it goes against. */
  against: string | null;
  checks: HubPageCheck[];
  metrics: HubShelfMetric[];
}

/** Only what is sent changes. */
export interface HubPrdEdit {
  title?: string;
  /** `metricId`: only on a person's own page. */
  bet?: Partial<Pick<HubBet, "build" | "who" | "to" | "by" | "because" | "collect" | "metricId">>;
  objection?: Partial<HubOnePage["objection"]>;
  effort?: Partial<HubOnePage["effort"]>;
  sees?: string[];
  check?: Partial<HubOnePage["check"]>;
  userStories?: string[];
  existing?: string[];
  notIncluded?: string[];
}

export interface HubPrdTalk {
  id: string;
  userId: number | null;
  userName: string | null;
  kind: "question" | "edit";
  body: string;
  status: "working" | "done" | "failed";
  reply: string | null;
  createdAt: string;
}

/** 12-30: a number Ally reads by itself once a week (ally-be `metric-readings.rules.ts`). */
export interface HubMetricReading {
  key: "active_orgs" | "learners_improving" | "practice_rating" | "practice_cost" | "bot_chat_cost";
  share?: number;
  people?: number;
  weeks?: number;
  of?: number;
}

export interface HubMetricValue {
  value: number;
  /** YYYY-MM-DD. */
  measuredOn: string;
  byName: string | null;
  /** Read by Ally itself. */
  auto: boolean;
}

export interface HubMetric extends HubShelfMetric {
  goalId: string | null;
  /** The strategy statement it measures; only for the people who keep the metrics. */
  goal: {
    section: string | null;
    statement: string | null;
    was: string | null;
    changed: "changed" | "removed" | null;
  } | null;
  /** Null: people add its values. */
  reading: HubMetricReading | null;
  /** Why the last weekly read gave no value. */
  readProblem: "too_few" | "failed" | null;
  /** Newest first. */
  values: HubMetricValue[];
}

export interface HubMetrics {
  canEdit: boolean;
  /** What a metric may measure: the strategy as it stands. */
  goals: { id: string; section: string; statement: string }[];
  metrics: HubMetric[];
}

export type HubMetricInput = Pick<HubShelfMetric, "name" | "unit" | "direction" | "how"> & {
  reading?: HubMetricReading | null;
  goalId?: string | null;
};

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const P = ApiEndpoints.PRODUCT_HUB;
const conflict = (error: unknown) => (error as { status?: unknown }).status === 409;
const talkTag = (id: string) => ({ type: tag, id: `prd-talk:${id}` });

export const productHubShelfApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    editHubPrd: builder.mutation<{ changed: string[] }, { id: string; edit: HubPrdEdit }>({
      query: ({ id, edit }) => ({ url: P.SHELF_PRD(id), method: HttpMethod.PATCH, body: edit }),
      // A 409: someone changed or decided it meanwhile, so read it again. The form keeps its edits.
      invalidatesTags: (_r, error) => (error && !conflict(error) ? [] : [tag]),
    }),
    getHubPrdTalk: builder.query<{ talk: HubPrdTalk[] }, string>({
      query: id => ({ url: P.SHELF_PRD_TALK(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [talkTag(id)],
    }),
    askHubPrd: builder.mutation<{ id: string }, { id: string; question: string }>({
      query: ({ id, question }) => ({
        url: P.SHELF_PRD_TALK(id),
        method: HttpMethod.POST,
        body: { question },
      }),
      // Only the thread: the PRD itself doesn't change. A 409 can be someone else's question.
      invalidatesTags: (_r, error, { id }) => (error && !conflict(error) ? [] : [talkTag(id)]),
    }),
    getHubPlan: builder.query<{ plan: HubPlan | null }, void>({
      query: () => ({ url: P.PLAN, method: HttpMethod.GET }),
      providesTags: [{ type: tag, id: "plan" }],
    }),
    getHubMetrics: builder.query<HubMetrics, void>({
      query: () => ({ url: P.METRICS, method: HttpMethod.GET }),
      providesTags: [{ type: tag, id: "metrics" }],
    }),
    // The first metric turns the shelf on and the last one turns it off, so every Hub read is stale.
    addHubMetric: builder.mutation<
      HubMetrics,
      HubMetricInput & { value?: number; measuredOn?: string }
    >({
      query: body => ({ url: P.METRICS, method: HttpMethod.POST, body }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
    changeHubMetric: builder.mutation<HubMetrics, { id: string } & Partial<HubMetricInput>>({
      query: ({ id, ...body }) => ({ url: P.METRIC(id), method: HttpMethod.PATCH, body }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
    measureHubMetric: builder.mutation<
      HubMetrics,
      { id: string; value: number; measuredOn?: string }
    >({
      query: ({ id, ...body }) => ({ url: P.METRIC_VALUES(id), method: HttpMethod.POST, body }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
    removeHubMetric: builder.mutation<HubMetrics, string>({
      query: id => ({ url: P.METRIC(id), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
  }),
});

export const {
  useEditHubPrdMutation,
  useGetHubPrdTalkQuery,
  useAskHubPrdMutation,
  useGetHubMetricsQuery,
  useGetHubPlanQuery,
  useAddHubMetricMutation,
  useChangeHubMetricMutation,
  useMeasureHubMetricMutation,
  useRemoveHubMetricMutation,
} = productHubShelfApi;
