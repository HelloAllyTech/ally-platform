import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubCaptureResult, HubCaptureSource, HubIdeaState } from "./productHubIdeas";
import type { HubNote } from "./productHubNotes";

/**
 * The Hub's front door (docs/product-hub/chunks/chunk-10c.md; CHUNK-10C-NOTES.md "API").
 * ally-be `src/product-hub/front-door`. One composer reads each message as an idea, a question
 * or a request; questions and requests are answered by the Hub agent, which sees only what the
 * asker may see and cites its sources. Every route needs the per-user `product_hub` toggle.
 */

/** "broken" (chunk 10l) only when the Hub setting `composerReportsBugs` is on. */
/** `unsure` (12-18): Home's one box did nothing and asks the person which kind it is. */
export type HubReading = "idea" | "question" | "request" | "broken" | "note" | "unsure";

/**
 * 12-15: what the person picked on Home's capture control. Sent, no classifier reads the message:
 * a note is saved, an Opportunity is captured and interviewed, a question answered, a bug filed.
 */
export type HubComposerKind = "note" | "opportunity" | "question" | "bug";
/** 12-18: what Home's one box sends: `auto` lets the Hub read the kind. */
export type HubSendKind = HubComposerKind | "auto";
/** The kinds the one box offers when it is not sure, most likely first. */
export type HubKindChoice = "note" | "question" | "bug";

/** A bug report Home filed (chunk 10l): through the sidebar's own bug-reports service. */
export interface HubComposerBug {
  /** The report's id (a Roadmap bug report, which Bug Hunter picks up). */
  id: string;
  code: string | null;
  /** False: saved, and handed to Bug Hunter within the hour. */
  queued: boolean;
  /** The Hub path that opens its bug. */
  path: string;
}

/** What Home sends about where it was typed, as the sidebar's form does (`collectBugReportContext`). */
export interface HubComposerContext {
  screen?: string;
  device?: string;
  os?: string;
  clientTimestamp?: string;
}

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
  /** 12-15: the question chat it is in; send it back to ask again there. Older ally-be: absent. */
  chatId?: string;
  status: "finished" | "budget_spent" | "failed" | "capped";
  text: string;
  citations: HubCitation[];
  actions: HubAgentAction[];
}

/** 12-15: a question chat in Recent chats (a question asked on Home, until it is an idea). */
export interface HubQuestionChat {
  id: string;
  title: string;
  activityAt: string;
  /** 12-15: `note` for a note (it opens read-only); a question chat otherwise. Older servers: absent. */
  kind?: "question" | "note";
}

export interface HubQuestionChatTurn {
  runId: string;
  words: string;
  mode: "answer" | "request";
  status: "running" | "finished" | "budget_spent" | "failed";
  text: string | null;
  citations: HubCitation[];
  at: string;
}

export interface HubQuestionChatDetail {
  id: string;
  title: string;
  /** Once a message in it was an idea: the idea it became (open that instead). */
  ideaId: string | null;
  turns: HubQuestionChatTurn[];
}

export interface HubComposerResult {
  decisionId: string;
  reading: HubReading;
  confidence?: number | null;
  capture?: HubCaptureResult;
  answer?: HubAgentReply;
  request?: HubAgentReply;
  bug?: HubComposerBug;
  /** 12-15: a note saved from the Note kind (nothing answers it). */
  note?: HubNote;
  /** "It's an idea, not a bug": the report stays (no route can withdraw one) and this is the note. */
  fromBug?: { reportKept: boolean };
  /** 12-18, `unsure`: the kinds to offer, most likely first. Nothing was done yet. */
  choices?: HubKindChoice[];
}

export interface HubSearchResult {
  /** `old_roadmap`: a Hub idea copied from the old Roadmap (it opens as an idea). */
  kind: "idea" | "opportunity" | "old_roadmap";
  id: string;
  ideaId: string;
  title: string;
  code: string | null;
  state: HubIdeaState;
  path: string;
  /**
   * The old Roadmap report's id when the result is a bug report copied from it (an app user's or
   * staff report): tagged Bug and opened on the Hub's bug page. Missing from older servers.
   */
  bugReportId?: string | null;
}

export interface HubActivityItem {
  id: string;
  kind: string;
  text: string;
  actor: { kind: "person" | "agent" | "code"; name: string | null };
  at: string;
}

/** Chunk 10f: what the composer agent decided one message was. */
type HubComposerActionKind =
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

interface HubComposerTurnResult {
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
      {
        words: string;
        source: HubCaptureSource;
        context?: HubComposerContext;
        /** 12-15: the question chat it was asked in, to carry it on. */
        chatId?: string;
        /** 12-15: the kind picked on Home's capture control; 12-18: `auto` for the one box. */
        kind?: HubSendKind;
      }
    >({
      query: body => ({ url: ApiEndpoints.PRODUCT_HUB.COMPOSER, method: HttpMethod.POST, body }),
      // A filed bug shows up in the Hub's Bugs (Bug Hunter's list) too.
      invalidatesTags: (r, error) =>
        error ? [] : r?.bug ? [...all, TAG_TYPES.BUG_HUNTER_FINDINGS] : all,
    }),
    /** Undo on a bug Home filed (chunk 10l): logged; the report stays, the words go back in the box. */
    undoHubBug: builder.mutation<{ decisionId: string; reportKept: boolean }, string>({
      query: decisionId => ({
        url: ApiEndpoints.PRODUCT_HUB.COMPOSER_UNDO_BUG(decisionId),
        method: HttpMethod.POST,
      }),
    }),
    /** "This was a question" / "Save as an idea": one click, logged as a switch. */
    switchHubReading: builder.mutation<
      HubComposerResult,
      {
        decisionId: string;
        /** 12-18: `note` only for a message the one box read as a question. */
        to: "idea" | "question" | "note";
        words: string;
        ideaId?: string;
        /** 12-18: the note the one box saved, withdrawn when it was a question. */
        noteId?: string;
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
    getHubQuestionChats: builder.query<HubQuestionChat[], void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.COMPOSER_CHATS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubQuestionChat: builder.query<HubQuestionChatDetail, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.COMPOSER_CHAT(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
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
  useUndoHubBugMutation,
  useSendHubComposerTurnMutation,
  useGetHubComposerTurnsQuery,
  useGetHubComposerAgentQuery,
  useGetHubQuestionChatsQuery,
  useGetHubQuestionChatQuery,
  useUndoHubComposerActionMutation,
  useSearchHubQuery,
  useGetHubIdeaActivityQuery,
  useGetHubOpportunityActivityQuery,
} = productHubFrontDoorApi;
