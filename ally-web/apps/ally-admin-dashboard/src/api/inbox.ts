import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

export type InboxChannel = "whatsapp" | "web" | "email";
/** The channel filter: a channel, or `widget`, the website widget's web chats (chunk 13). */
export type InboxChannelFilter = InboxChannel | "widget";
export type InboxView = "needs_person" | "live" | "all";

/** One chat in the inbox (ally-be `InboxService`). */
export interface InboxItem {
  id: string;
  chatbotId: string;
  assistant: string;
  channel: InboxChannel;
  /** `widget`: a chat started in the website widget (chunk 13), shown as "Website". */
  source: "widget" | null;
  visitor: string;
  preview: string;
  lastMessageAt: string;
  unread: number;
  state: "assistant" | "needs_person" | "held";
  needsPersonReason: "asked" | "declined_twice" | "assistant" | "crisis" | null;
  heldBy: { id: number; name: string | null } | null;
  safety: boolean;
  /** TF1 S5: one row per person; how many chats they have with this assistant. */
  chats?: number;
}

/** RX1 A5: why a safety reply was wrong (ally-be `risk-case-report.service.ts`). */
export type SafetyReportReason = "not_needed" | "wrong_kind" | "wrong_moment";

export interface InboxMessage {
  id: string;
  role: "user" | "assistant" | "agent_human";
  text: string;
  citations: { title?: string; source_url?: string | null }[];
  handledBy: string | null;
  /** RX1: the safety reply family the risk policy chose, or null. */
  riskFamily?: string | null;
  at: string;
  sentBy: { id: number; name: string | null } | null;
  rating: "up" | "down" | null;
  ratingReason: string | null;
  /** WA-A §3: what WhatsApp says happened to a message sent to the person. */
  status?: InboxDeliveryStatus | null;
  /** WA-A §3: a failed send's reason in plain words. */
  failedReason?: string | null;
  /** WA-A: voice notes (with their transcript), images and documents, as short-lived links. */
  attachments?: InboxAttachment[];
}

export type InboxDeliveryStatus = "sent" | "delivered" | "read" | "failed";

export interface InboxAttachment {
  /** MM1: `video` for a library video the assistant sent. */
  kind: "audio" | "image" | "document" | "video";
  mimeType: string;
  filename: string | null;
  caption: string | null;
  voice: boolean;
  transcript: string | null;
  transcriptError: string | null;
  durationSec: number | null;
  /** Null when the file couldn't be stored (the message is still shown). */
  url: string | null;
  /** MM1: the library item's (or source file's) title, on a file the assistant sent. */
  title?: string | null;
}

export interface InboxThread extends InboxItem {
  /** Whose chat it is (chunk 8a): what the assistant remembers is per person. */
  contactId: string | null;
  intake: { id: string; label: string; value: string }[];
  /** WhatsApp only: the team can reply until then. */
  replyWindowClosesAt: string | null;
  messages: InboxMessage[];
  /** TF1 S5: the person's other chats here, newest first. */
  otherChats?: { id: string; channel: InboxChannel; lastMessageAt: string; preview: string }[];
  /** TF1 S5: set when they have a newer chat on this channel, where replies reach them. */
  newerChatId?: string | null;
}

/** One thing the assistant remembers about a person (chunk 8a). */
export interface MemoryLine {
  id: string;
  section: "preferences" | "context" | "open_items";
  text: string;
  /** When they last said it. */
  saidAt: string;
  /** When it goes on its own; null: kept until forgotten. */
  expiresAt: string | null;
  /** `owner`: changed by someone on the team. */
  sourceKind: "person" | "owner";
  sourceMessageId: string | null;
  sourceConversationId: string | null;
}

export interface PersonMemory {
  /** False: the assistant doesn't remember people between chats. */
  on: boolean;
  name: string | null;
  /** The open chat's pre-chat answers the assistant reads (never phone or email). */
  beforeChat: { label: string; value: string }[];
  /** The open chat's rolling summary, when it has one. */
  summary: string | null;
  /** MESH5: the summariser helper's note at this chat's end, staff only. */
  chatEndNote?: {
    summary: string;
    asks: string[];
    openItems: string[];
    reason: "handover" | "idle";
    at: string;
  } | null;
  /** What it never keeps. */
  neverStore: string[];
  lines: MemoryLine[];
}

export interface InboxCounts {
  unread: number;
  needsPerson: number;
  safety: number;
  /** UX2: people in the list (one row each), by channel, and chatting in the last 15 minutes. */
  people?: {
    all: number;
    whatsapp: number;
    web: number;
    widget: number;
    live: number;
    whatsappLive?: number;
    /** FX21 TA-7: chats waiting for a person (one row each in "Waiting for you"). */
    needsPerson?: number;
  };
}

/**
 * FX21 TA-11: the list and the counts only. A chat marked read refreshes these, never the open
 * chat: reading a chat marks it read, and refetching it on its own "read" event looped (463
 * requests for one open chat).
 */
export const INBOX_LISTS = { type: TAG_TYPES.INBOX, id: "LISTS" } as const;

/** The inbox (chunk 11a): every channel's chats, a person stepping in. */
export const inboxApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getInbox: builder.query<
      InboxItem[],
      { view?: InboxView; channel?: InboxChannelFilter; chatbotId?: string }
    >({
      query: params => ({
        url: ApiEndpoints.INBOX.CONVERSATIONS,
        method: HttpMethod.GET,
        params,
      }),
      providesTags: [TAG_TYPES.INBOX, INBOX_LISTS],
    }),
    getInboxCounts: builder.query<InboxCounts, { chatbotId?: string } | void>({
      query: args => ({
        url: ApiEndpoints.INBOX.COUNTS,
        method: HttpMethod.GET,
        params: args && args.chatbotId ? { chatbotId: args.chatbotId } : undefined,
      }),
      providesTags: [TAG_TYPES.INBOX, INBOX_LISTS],
    }),
    getInboxThread: builder.query<InboxThread, { chatbotId: string; id: string }>({
      query: ({ chatbotId, id }) => ({
        url: ApiEndpoints.INBOX.THREAD(chatbotId, id),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.INBOX],
    }),
    takeOver: builder.mutation<{ ok: true }, { chatbotId: string; id: string }>({
      query: ({ chatbotId, id }) => ({
        url: ApiEndpoints.INBOX.TAKE_OVER(chatbotId, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    handBack: builder.mutation<{ ok: true }, { chatbotId: string; id: string }>({
      query: ({ chatbotId, id }) => ({
        url: ApiEndpoints.INBOX.HAND_BACK(chatbotId, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    replyInInbox: builder.mutation<
      { messageId: string },
      { chatbotId: string; id: string; text: string; buttons?: string[] }
    >({
      query: ({ chatbotId, id, text, buttons }) => ({
        url: ApiEndpoints.INBOX.REPLY(chatbotId, id),
        method: HttpMethod.POST,
        body: buttons?.length ? { text, buttons } : { text },
      }),
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    // RX1 A5: "this safety reply was wrong", filed as a case for Ally to review.
    reportSafetyReply: builder.mutation<
      { id: string; created: boolean },
      {
        chatbotId: string;
        id: string;
        messageId: string;
        reason: SafetyReportReason;
        note?: string;
      }
    >({
      query: ({ chatbotId, id, messageId, reason, note }) => ({
        url: ApiEndpoints.INBOX.SAFETY_REPORT(chatbotId, id, messageId),
        method: HttpMethod.POST,
        body: note?.trim() ? { reason, note: note.trim() } : { reason },
      }),
    }),
    // WA-A §3: a file on the chat's WhatsApp, with an optional caption.
    attachInInbox: builder.mutation<
      { messageId: string },
      { chatbotId: string; id: string; file: File; text?: string }
    >({
      query: ({ chatbotId, id, file, text }) => {
        const body = new FormData();
        body.append("file", file);
        if (text?.trim()) body.append("text", text.trim());
        return {
          url: ApiEndpoints.INBOX.ATTACH(chatbotId, id),
          method: HttpMethod.POST,
          body,
        };
      },
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    // What the assistant remembers (chunk 8a). Tagged with the inbox, so a new reply refreshes it.
    getPersonMemory: builder.query<
      PersonMemory,
      { chatbotId: string; contactId: string; conversationId?: string }
    >({
      query: ({ chatbotId, contactId, conversationId }) => ({
        url: ApiEndpoints.INBOX.MEMORY(chatbotId, contactId),
        method: HttpMethod.GET,
        params: conversationId ? { conversationId } : undefined,
      }),
      providesTags: [TAG_TYPES.INBOX],
    }),
    forgetMemoryLine: builder.mutation<{ forgotten: true }, { chatbotId: string; id: string }>({
      query: ({ chatbotId, id }) => ({
        url: ApiEndpoints.INBOX.FORGET_LINE(chatbotId, id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    editMemoryLine: builder.mutation<
      { id: string; text: string },
      { chatbotId: string; id: string; text: string }
    >({
      query: ({ chatbotId, id, text }) => ({
        url: ApiEndpoints.INBOX.MEMORY_LINE(chatbotId, id),
        method: HttpMethod.PATCH,
        body: { text },
      }),
      invalidatesTags: [TAG_TYPES.INBOX],
    }),
    forgetPerson: builder.mutation<{ forgotten: number }, { chatbotId: string; contactId: string }>(
      {
        query: ({ chatbotId, contactId }) => ({
          url: ApiEndpoints.INBOX.FORGET_PERSON(chatbotId, contactId),
          method: HttpMethod.POST,
        }),
        invalidatesTags: [TAG_TYPES.INBOX],
      },
    ),
  }),
});

export const {
  useGetInboxQuery,
  useGetInboxCountsQuery,
  useGetInboxThreadQuery,
  useTakeOverMutation,
  useHandBackMutation,
  useReplyInInboxMutation,
  useReportSafetyReplyMutation,
  useAttachInInboxMutation,
  useGetPersonMemoryQuery,
  useForgetMemoryLineMutation,
  useEditMemoryLineMutation,
  useForgetPersonMutation,
} = inboxApi;
