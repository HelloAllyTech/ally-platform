import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubPrdDocument } from "./productHubRoadmap";
import type {
  HubIdeaPage,
  HubMiniPrd,
  HubOnePage,
  HubPageCheck,
  HubPrdEdit,
  HubShelf,
} from "./productHubShelf";

/**
 * 12-15 (plan.md HP11): a manual Opportunity ends in the product owner's decision. An idea whose
 * interview settles goes to Settings' product owners by itself; the first to decide settles it.
 * Accept names a person (they lead it, Accepted for building) or Builder; Reject needs feedback,
 * and the idea is Closed until its creator reopens it and sends it again. ally-be
 * `src/product-hub/owner-decisions`.
 */
export type HubOwnerDecisionStatus = "waiting" | "accepted" | "rejected" | "withdrawn";
/** A person's idea, or (later, the weekly generator) a draft the Hub agent wrote. */
export type HubOwnerDecisionOrigin = "manual" | "agent";

export interface HubOwnerDecisionRound {
  id: string;
  round: number;
  status: HubOwnerDecisionStatus;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: { userId: number; name: string | null } | null;
  assignee: "person" | "builder" | null;
  assigneeUser: { userId: number; name: string | null } | null;
  feedback: string | null;
  /** The Opportunity an accept made. */
  code: string | null;
}

/** 12-22: one part of a manual Opportunity, with who wrote it. */
export interface HubDraftPart {
  pieceId: string;
  key: string;
  label: string;
  by: "person" | "agent";
  /**
   * `open`: a question the agent couldn't settle. `conflict`: it goes against the strategy.
   * `remark` (12-23): how it doesn't fit the definitions in Settings.
   */
  state: "answer" | "open" | "conflict" | "remark";
  text: string;
  sources: string[];
}

export interface HubIdeaOwnerDecision {
  ideaId: string;
  latest: HubOwnerDecisionRound | null;
  rounds: HubOwnerDecisionRound[];
  /** After a rejection and a reopen, once every section is settled again. */
  canSendAgain: boolean;
  /** 12-22: the agent wrote part of it, so its creator reads and sends it (older ally-be: absent). */
  canSend?: boolean;
  parts?: HubDraftPart[];
  /** 12-29: its page and checks, for its writer. Null without a metric, or once it is sent. */
  page?: HubIdeaPage | null;
  owners: { userId: number; name: string | null }[];
}

export interface HubOwnerDecisionDetail extends HubOwnerDecisionRound {
  origin: HubOwnerDecisionOrigin;
  generatedDraftId: string | null;
  /** Null on an `agent` row (chunk 13g): it has a generated draft, and no creator. */
  ideaId: string | null;
  title: string;
  from: { userId: number; name: string | null } | null;
  canDecide: boolean;
  earlier: HubOwnerDecisionRound[];
  /** 12-22 (older ally-be: absent). */
  parts?: HubDraftPart[];
  /** 12-29: the page it was sent with. Null: sent before there was a metric. */
  page?: {
    onePage: HubOnePage;
    miniPrd: HubMiniPrd | null;
    checks: HubPageCheck[];
  } | null;
}

/** 12-24: one Opportunity I accepted or rejected, for the Decided list. */
export interface HubOwnerDecided extends HubOwnerDecisionRound {
  title: string | null;
}

/** 12-28: what a proposal's place in Decisions rests on. */
export interface HubDecisionWhy {
  people: number;
  /** Kinds of source besides people's notes. */
  sources: number;
  /** The strategy statement it serves. */
  lane: string | null;
  /** The earlier decision it is most like. */
  like: { title: string; accepted: boolean } | null;
  /** Notes about the same thing that came in after it was written up. */
  newNotes: number;
}

/** 12-28: one click says why; `other` needs words. */
export type HubRejectReason =
  | "not_priority"
  | "already_have"
  | "off_strategy"
  | "unclear"
  | "other";

export interface HubMyDecisions {
  /** Chunk 13g: `agent` rows are drafts the Hub agent wrote: no idea, no creator. */
  owner: {
    id: string;
    origin: HubOwnerDecisionOrigin;
    ideaId: string | null;
    /** Set on an `agent` row: the draft it decides. */
    generatedDraftId?: string | null;
    title: string;
    /** 12-22: an `agent` row's draft summary, for its Decisions card. */
    summary?: string | null;
    round: number;
    since: string;
    from: { userId: number; name: string | null } | null;
    earlierFeedback: string | null;
    /** 12-28: put off, and nothing new has backed it since (older ally-be: absent). */
    notNow?: boolean;
    why?: HubDecisionWhy | null;
  }[];
  assigned: {
    id: string;
    origin: HubOwnerDecisionOrigin;
    /** Null on an `agent` row: it links by `code`. */
    ideaId: string | null;
    title: string | null;
    code: string | null;
    since: string | null;
    by: { userId: number | null; name: string | null };
  }[];
}

export interface HubDraftChange {
  id: string;
  body: string;
  by: { userId: number | null; name: string | null };
  mine: boolean;
  at: string;
  status: "working" | "applied" | "unchanged" | "failed";
  reply: string | null;
  heading: string | null;
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubOwnerDecisionsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** 12-29: the PRDs waiting for a decision. Off until there is a metric. */
    getHubShelf: builder.query<HubShelf, void>({
      query: () => ({ url: P.SHELF, method: HttpMethod.GET }),
      providesTags: all,
    }),
    /** 12-30: write more PRDs today. Answers with the new list. */
    moreHubPrds: builder.mutation<HubShelf, void>({
      query: () => ({ url: P.SHELF_MORE, method: HttpMethod.POST }),
      invalidatesTags: all,
    }),
    /** 12-30: approve a change to an approved PRD's bet, or keep the old bet. */
    decideHubBetChange: builder.mutation<unknown, { id: string; yes: boolean; comment?: string }>({
      query: ({ id, ...body }) => ({
        url: P.SHELF_CHANGE_DECIDE(id),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: all,
    }),
    sendBackHubOwnerDecision: builder.mutation<unknown, { id: string; comment: string }>({
      query: ({ id, comment }) => ({
        url: P.OWNER_DECISION_ACT(id, "send-back"),
        method: HttpMethod.POST,
        body: { comment },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubMyDecisions: builder.query<HubMyDecisions, null>({
      query: () => ({ url: P.OWNER_DECISIONS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOwnerDecided: builder.query<HubOwnerDecided[], void>({
      query: () => ({ url: P.OWNER_DECISIONS_DECIDED, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOwnerDecision: builder.query<HubOwnerDecisionDetail, string>({
      query: id => ({ url: P.OWNER_DECISION(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    acceptHubOwnerDecision: builder.mutation<
      { code: string; opportunityId: string; assignee: "person" | "builder" },
      {
        id: string;
        assignee: "person" | "builder";
        assigneeUserId?: number;
        /** 12-29: approve only these parts, by their place in `miniPrd.userStories`. */
        keep?: number[];
        /** 12-29: the PRD as it was read: a 409 when someone changed it since. */
        version?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: P.OWNER_DECISION_ACT(id, "accept"),
        method: HttpMethod.POST,
        body,
      }),
      // With a version, a 409 means what is on screen is old: read it again.
      invalidatesTags: (_r, error, { version }) =>
        error && !(version && (error as { status?: unknown }).status === 409) ? [] : all,
    }),
    rejectHubOwnerDecision: builder.mutation<
      { status: "rejected" },
      { id: string; reason: HubRejectReason; feedback?: string }
    >({
      query: ({ id, ...body }) => ({
        url: P.OWNER_DECISION_ACT(id, "reject"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    notNowHubOwnerDecision: builder.mutation<{ notNow: boolean }, { id: string; on: boolean }>({
      query: ({ id, on }) => ({
        url: P.OWNER_DECISION_ACT(id, "not-now"),
        method: HttpMethod.POST,
        body: { on },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    seenHubOwnerDecision: builder.mutation<{ ok: boolean }, string>({
      query: id => ({ url: P.OWNER_DECISION_ACT(id, "seen"), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubIdeaOwnerDecision: builder.query<HubIdeaOwnerDecision, string>({
      query: id => ({ url: P.IDEA_OWNER_DECISION(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    sendHubIdeaAgain: builder.mutation<HubIdeaOwnerDecision, string>({
      query: id => ({ url: P.IDEA_OWNER_DECISION(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    /** With no edit, the page is written again from the interview. Either way it is checked. */
    checkHubIdeaPage: builder.mutation<HubIdeaOwnerDecision, { ideaId: string; edit?: HubPrdEdit }>(
      {
        query: ({ ideaId, edit }) => ({
          url: P.IDEA_PAGE(ideaId),
          method: HttpMethod.POST,
          body: edit ? { edit } : {},
        }),
        invalidatesTags: (_r, error) => (error ? [] : all),
      },
    ),
    correctHubDraftPart: builder.mutation<
      { parts: HubDraftPart[] },
      { ideaId: string; ideaPieceId: string; criterionKey: string; words: string }
    >({
      query: ({ ideaId, ...body }) => ({
        url: `${P.IDEA_INTERVIEW(ideaId)}/written`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubIdeaDraft: builder.query<HubPrdDocument, { ideaId: string; version?: number | null }>({
      query: ({ ideaId, version }) => ({
        url: P.IDEA_DRAFT(ideaId),
        method: HttpMethod.GET,
        params: version ? { version } : undefined,
      }),
      providesTags: all,
    }),
    getHubDraftChanges: builder.query<{ changes: HubDraftChange[] }, string>({
      query: id => ({ url: P.IDEA_DRAFT_CHANGES(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: tag, id: `draft-changes:${id}` }],
    }),
    askHubDraftChange: builder.mutation<{ id: string }, { ideaId: string; body: string }>({
      query: ({ ideaId, body }) => ({
        url: P.IDEA_DRAFT_CHANGES(ideaId),
        method: HttpMethod.POST,
        body: { body },
      }),
      invalidatesTags: (_r, error, { ideaId }) =>
        error ? [] : [{ type: tag, id: `draft-changes:${ideaId}` }],
    }),
  }),
});

export const {
  useGetHubShelfQuery,
  useDecideHubBetChangeMutation,
  useMoreHubPrdsMutation,
  useSendBackHubOwnerDecisionMutation,
  useGetHubMyDecisionsQuery,
  useGetHubOwnerDecidedQuery,
  useGetHubOwnerDecisionQuery,
  useAcceptHubOwnerDecisionMutation,
  useRejectHubOwnerDecisionMutation,
  useNotNowHubOwnerDecisionMutation,
  useSeenHubOwnerDecisionMutation,
  useGetHubIdeaOwnerDecisionQuery,
  useSendHubIdeaAgainMutation,
  useCheckHubIdeaPageMutation,
  useCorrectHubDraftPartMutation,
  useGetHubIdeaDraftQuery,
  useGetHubDraftChangesQuery,
  useAskHubDraftChangeMutation,
} = productHubOwnerDecisionsApi;

/** The draft changed (a change applied): the PRD and the rest of the Hub re-read. */
export const hubDraftChanged = () =>
  productHubOwnerDecisionsApi.util.invalidateTags([TAG_TYPES.PRODUCT_HUB_IDEAS]);
