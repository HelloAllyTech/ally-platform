import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubCaptureResult, HubCaptureSource, HubIdeaState } from "./productHubIdeas";

/**
 * The Hub's front door (docs/product-hub/chunks/chunk-10c.md; CHUNK-10C-NOTES.md "API").
 * ally-be `src/product-hub/front-door`. One composer reads each message as an idea, a question
 * or a request; questions and requests are answered by the Hub agent, which sees only what the
 * asker may see and cites its sources. Every route needs the per-user `product_hub` toggle.
 */

export type HubReading = "idea" | "question" | "request";

export interface HubCitation {
  kind: "idea" | "opportunity" | "document" | "old_roadmap" | "needs_you";
  id: string;
  label: string;
  /** The admin path the link opens. */
  path: string;
}

export interface HubAgentAction {
  id: string;
  action: string;
  summary: string;
  undoable: boolean;
  undone: boolean;
}

export interface HubAgentReply {
  runId: string;
  status: "finished" | "budget_spent" | "failed" | "capped";
  text: string;
  citations: HubCitation[];
  actions: HubAgentAction[];
}

export interface HubComposerResult {
  decisionId: string;
  reading: HubReading;
  confidence?: number | null;
  capture?: HubCaptureResult;
  answer?: HubAgentReply;
  request?: HubAgentReply;
}

export interface HubSearchResult {
  kind: "idea" | "opportunity";
  id: string;
  ideaId: string;
  title: string;
  code: string | null;
  state: HubIdeaState;
  path: string;
}

export interface HubActivityItem {
  id: string;
  kind: string;
  text: string;
  actor: { kind: "person" | "agent" | "code"; name: string | null };
  at: string;
}

/** Chunk 10f: what the composer agent decided one message was. */
export type HubComposerActionKind =
  | "answer"
  | "new_idea"
  | "question_back"
  | "correction"
  | "pass"
  | "not_sure"
  | "skip"
  | "same_as"
  | "undo_previous";

export interface HubComposerTurn {
  id: string;
  ideaId: string | null;
  words: string;
  /** agent: the composer agent read it; rule: the simple rule (setting off, or a failed call). */
  mode: "agent" | "rule";
  /** The Hub's reply; empty for a plain answer. */
  reply: string;
  actions: {
    kind: HubComposerActionKind;
    status: "done" | "failed";
    ideaId: string | null;
    title: string | null;
    undoable: boolean;
    undone: boolean;
  }[];
  createdAt: string;
}

export interface HubComposerTurnResult {
  turn: HubComposerTurn;
  /** Ideas the message started, as the capture card shows them. */
  captures: HubCaptureResult[];
}

const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];
/** Refetch only after a write that went through: a refused one changed nothing. */
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);

export const productHubFrontDoorApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    sendHubComposer: builder.mutation<
      HubComposerResult,
      { words: string; source: HubCaptureSource }
    >({
      query: body => ({ url: ApiEndpoints.PRODUCT_HUB.COMPOSER, method: HttpMethod.POST, body }),
      invalidatesTags: onSuccess,
    }),
    /** "This was a question" / "Save as an idea": one click, logged as a switch. */
    switchHubReading: builder.mutation<
      HubComposerResult,
      {
        decisionId: string;
        to: "idea" | "question";
        words: string;
        ideaId?: string;
        source?: HubCaptureSource;
      }
    >({
      query: ({ decisionId, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_SWITCH(decisionId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    keepHubReading: builder.mutation<{ ok: boolean }, string>({
      query: decisionId => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_KEEP(decisionId),
        method: HttpMethod.POST,
      }),
    }),
    undoHubAction: builder.mutation<{ undone: boolean }, string>({
      query: actionId => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_UNDO(actionId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    /** Chunk 10f: one composer message in its chat, on Home or an idea page. */
    sendHubComposerTurn: builder.mutation<
      HubComposerTurnResult,
      { words: string; source: HubCaptureSource; ideaId?: string; questionId?: string }
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_TURNS,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    /** Whether composer messages go through the composer agent (the Hub setting). */
    getHubComposerAgent: builder.query<{ on: boolean }, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.COMPOSER_AGENT, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubComposerTurns: builder.query<{ turns: HubComposerTurn[] }, string>({
      query: id => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_COMPOSER_TURNS(id),
        method: HttpMethod.GET,
      }),
      providesTags: all,
    }),
    undoHubComposerAction: builder.mutation<
      { turn: HubComposerTurn },
      { turnId: string; index: number }
    >({
      query: ({ turnId, index }) => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_TURN_UNDO(turnId, index),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    searchHub: builder.query<{ query: string; results: HubSearchResult[] }, string>({
      query: q => ({ url: ApiEndpoints.PRODUCT_HUB.SEARCH, method: HttpMethod.GET, params: { q } }),
      providesTags: all,
    }),
    getHubIdeaActivity: builder.query<{ items: HubActivityItem[] }, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_ACTIVITY(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOpportunityActivity: builder.query<{ items: HubActivityItem[] }, string>({
      query: code => ({
        url: ApiEndpoints.PRODUCT_HUB.OPPORTUNITY_ACTIVITY(code),
        method: HttpMethod.GET,
      }),
      providesTags: all,
    }),
  }),
});

export const {
  useSendHubComposerMutation,
  useSwitchHubReadingMutation,
  useKeepHubReadingMutation,
  useUndoHubActionMutation,
  useSendHubComposerTurnMutation,
  useGetHubComposerTurnsQuery,
  useGetHubComposerAgentQuery,
  useUndoHubComposerActionMutation,
  useSearchHubQuery,
  useGetHubIdeaActivityQuery,
  useGetHubOpportunityActivityQuery,
} = productHubFrontDoorApi;
