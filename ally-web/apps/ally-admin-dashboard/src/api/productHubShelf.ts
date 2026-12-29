import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * 12-29: the shelf of three one-page PRDs, each a bet on one metric, and the metrics themselves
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
  } | null;
  /** The metric as it stood when the bet was written. */
  metric: HubShelfMetric;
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

export type HubShelfItem =
  | {
      kind: "person";
      decisionId: string;
      ideaId: string;
      title: string;
      summary: string | null;
      from: string | null;
      since: string;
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

/** Only what is sent changes. */
export interface HubPrdEdit {
  title?: string;
  bet?: Partial<Pick<HubBet, "build" | "who" | "to" | "by" | "because" | "collect">>;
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

export interface HubMetricValue {
  value: number;
  /** YYYY-MM-DD. */
  measuredOn: string;
  byName: string | null;
}

export interface HubMetric extends HubShelfMetric {
  goalId: string | null;
  /** Newest first. */
  values: HubMetricValue[];
}

export interface HubMetrics {
  canEdit: boolean;
  metrics: HubMetric[];
}

export type HubMetricInput = Pick<HubShelfMetric, "name" | "unit" | "direction" | "how">;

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
  useAddHubMetricMutation,
  useChangeHubMetricMutation,
  useMeasureHubMetricMutation,
  useRemoveHubMetricMutation,
} = productHubShelfApi;
