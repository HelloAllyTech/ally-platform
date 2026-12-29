import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Passing questions and Needs you (docs/product-hub/chunks/chunk-07.md; CHUNK-07-NOTES.md). ally-be
 * `src/product-hub/needs-you`, `/v1/product-hub/needs-you*`, behind the per-user `product_hub`
 * toggle. A card moves only for its owner (while it waits on them) or its holder; ally-be decides
 * who it may go to and whose answer counts.
 *
 * Shares the ideas' cache tag: passing or answering changes the idea page's interview too.
 */

export interface HubNeedsYouItem {
  id: string;
  ideaId: string;
  ideaTitle: string;
  owner: { userId: number; name: string | null };
  question: {
    text: string;
    why: string;
    researchNote: string | null;
    format: string;
    /** Chunk 10q: exactly one is recommended (`answer-first.rules.ts`). */
    options: { label: string; consequence?: string; recommended?: boolean }[];
  };
  checks: { key: string; label: string }[];
  from: { userId: number | null; name: string | null; note: string | null };
  sentBack: boolean;
  /** Names along the chain, the idea's owner first. */
  chain: (string | null)[];
  passes: number;
  canPassOn: boolean;
  sendBackTo: { userId: number; name: string | null } | null;
  whyYou: string;
  /** Whether my answer counts for the card's checks (Settings' "answered by"). */
  counts: "all" | "some" | "none";
  /** What the idea's owner will see once I answer. */
  credit: string;
  heldSince: string | null;
  piece: {
    name: string;
    state: "open" | "locked";
    met: number;
    total: number;
    checks: {
      key: string;
      label: string;
      verdict: "met" | "partly_met" | "missing";
      yours: boolean;
      quote: string | null;
    }[];
  } | null;
  otherPieces: { name: string; state: "open" | "locked" }[];
  related: { text: string; answer: string | null; by: string | null }[];
}

export interface HubUpdate {
  id: string;
  kind:
    | "passed_to_you"
    | "sent_back"
    | "answered"
    | "reminder"
    | "withdrawn"
    // Chunk 08: your idea is an Opportunity, you lead one, you choose one's leader.
    | "opportunity"
    | "leading"
    | "choose_leader"
    | "mentioned"
    // 12-25: a plan you saved from Claude Code wasn't added, and why.
    | "plan_left_out"
    // 12-30: your change to an approved PRD's bet was decided.
    | "bet_change";
  ideaId: string | null;
  questionId: string | null;
  actorName: string | null;
  /** The Opportunity an opportunity/leading/choose_leader update names (null on other kinds). */
  opportunityId?: string | null;
  opportunityCode?: string | null;
  text: string;
  unread: boolean;
  createdAt: string;
}

/** A Strategy fit answer "worth doing outside the strategy bets", waiting on the product owner. */
export interface HubHeldBetDecision {
  id: string;
  ideaId: string;
  ideaTitle: string;
  ownerName: string | null;
  criterionKey: string;
  reason: string;
  createdAt: string;
}

/** An Opportunity whose leader I choose now, by the Roadmap list's own rule (`youChoose`). */
export interface HubLeaderDecision {
  code: string;
  ideaId: string;
  title: string;
  text: string;
  since: string;
}

/** Revamp R7: an Opportunity PRD section where the Hub's newer text waits on someone's edit. */
export interface HubEditToReview {
  code: string;
  title: string;
  ideaId: string;
  section: string;
  heading: string;
  baseVersion: number;
  editedBy: string | null;
  proposedAt: string | null;
}

/** Revamp R7: a draft margin thread I'm part of whose latest word is someone else's. */
export interface HubReplyWaiting {
  ideaId: string;
  ideaTitle: string;
  noteId: string;
  kind: "hub" | "comment";
  quote: string | null;
  from: string | null;
  text: string;
  at: string;
}

/** Revamp R8: an idea of mine with nothing left to ask, waiting to become an Opportunity. */
export interface HubReadyIdea {
  ideaId: string;
  title: string;
  since: string;
}

/** Revamp R8: an Opportunity I lead (or own, leaderless) still To build after the stuck limit. */
export interface HubStuckOpportunity {
  code: string;
  ideaId: string;
  title: string;
  since: string;
  days: number;
}

/** The header count; older ally-be sends `count` only. */
export interface HubNeedsYouCount {
  count: number;
  questions?: number;
  edits?: number;
  replies?: number;
  ready?: number;
  stuck?: number;
}

export interface HubNeedsYou {
  items: HubNeedsYouItem[];
  /** Older ally-be: absent. */
  betDecisions?: HubHeldBetDecision[];
  /** Older ally-be: absent (decisions then come from `choose_leader` updates). */
  leaderDecisions?: HubLeaderDecision[];
  /** Revamp R7 (older ally-be: absent). */
  edits?: HubEditToReview[];
  replies?: HubReplyWaiting[];
  /** Revamp R8 (older ally-be: absent). */
  ready?: HubReadyIdea[];
  stuck?: HubStuckOpportunity[];
  /**
   * 12-30: the day's questions, from every agent and person together, for someone who decides
   * (null for everyone else, absent on an older ally-be).
   */
  questionDay?: { limit: number; asked: number; waiting: number } | null;
  secondsPerCard: number;
  updates: HubUpdate[];
  unread: number;
}

export interface HubPassPerson {
  userId: number;
  name: string | null;
  tags: string[];
  suggested: boolean;
  counts: "all" | "some" | "none";
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);
const q = ApiEndpoints.PRODUCT_HUB.NEEDS_YOU_QUESTION;

export const productHubNeedsYouApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubNeedsYou: builder.query<HubNeedsYou, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.NEEDS_YOU, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubNeedsYouCount: builder.query<HubNeedsYouCount, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.NEEDS_YOU_COUNT, method: HttpMethod.GET }),
      providesTags: all,
      // The badge is polled; the list isn't. When the count moves, read the list again so the
      // badge, Needs you and Home's card agree (audit 12-10 #3).
      async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        const prev = productHubNeedsYouApi.endpoints.getHubNeedsYouCount.select()(
          getState() as never,
        ).data;
        try {
          const { data } = await queryFulfilled;
          if (prev && prev.count !== data.count)
            void dispatch(
              productHubNeedsYouApi.endpoints.getHubNeedsYou.initiate(undefined, {
                forceRefetch: true,
                subscribe: false,
              }),
            );
        } catch {
          // The badge keeps its last count.
        }
      },
    }),
    getHubPassPeople: builder.query<{ people: HubPassPerson[] }, string>({
      query: questionId => ({ url: q(questionId, "people"), method: HttpMethod.GET }),
    }),
    passHubQuestion: builder.mutation<
      HubNeedsYou,
      { questionId: string; toUserId: number; note?: string }
    >({
      query: ({ questionId, toUserId, note }) => ({
        url: q(questionId, "pass"),
        method: HttpMethod.POST,
        body: note ? { toUserId, note } : { toUserId },
      }),
      invalidatesTags: onSuccess,
    }),
    sendBackHubQuestion: builder.mutation<HubNeedsYou, { questionId: string; reason?: string }>({
      query: ({ questionId, reason }) => ({
        url: q(questionId, "send-back"),
        method: HttpMethod.POST,
        body: reason ? { reason } : {},
      }),
      invalidatesTags: onSuccess,
    }),
    answerHeldQuestion: builder.mutation<HubNeedsYou, { questionId: string; answer: string }>({
      query: ({ questionId, answer }) => ({
        url: q(questionId, "answer"),
        method: HttpMethod.POST,
        body: { answer },
      }),
      invalidatesTags: onSuccess,
    }),
    notSureHeldQuestion: builder.mutation<HubNeedsYou, { questionId: string; note?: string }>({
      query: ({ questionId, note }) => ({
        url: q(questionId, "not-sure"),
        method: HttpMethod.POST,
        body: note ? { note } : {},
      }),
      invalidatesTags: onSuccess,
    }),
    readHubUpdates: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.NEEDS_YOU_READ, method: HttpMethod.POST }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetHubNeedsYouQuery,
  useGetHubNeedsYouCountQuery,
  useGetHubPassPeopleQuery,
  usePassHubQuestionMutation,
  useSendBackHubQuestionMutation,
  useAnswerHeldQuestionMutation,
  useNotSureHeldQuestionMutation,
  useReadHubUpdatesMutation,
} = productHubNeedsYouApi;
