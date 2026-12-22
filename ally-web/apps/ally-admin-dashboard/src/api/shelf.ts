import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** MESH5: the shelf, as the builder sees it (`v1/chatbots/:id/shelf`). Off: every route 404s. */
export type ShelfPartKind = "list" | "steps" | "rule" | "exact_answers" | "helper";

export interface ShelfCard {
  id: string;
  scope: "official" | "account";
  kind: ShelfPartKind;
  title: string;
  description: string;
  languages: string[];
  version: number;
  labels: {
    official: boolean;
    clinicianReviewed: { name: string; at: string } | null;
    yours: boolean;
    testedAt: string | null;
  };
}

export interface ShelfUpdate {
  useId: string;
  partId: string;
  title: string;
  from: number;
  to: number;
  changes: string | null;
}

export interface ShelfWaiting {
  index: number;
  title: string;
  kind: ShelfPartKind;
  addedAt: string;
}

/** MESH5: what "Save this part" offers for a bot. */
export interface ShelfSavable {
  lists: Array<{ key: string; name: string }>;
  /** The session's title, or null without one. */
  session: string | null;
  rules: string[];
  exactAnswers: number;
}

export interface ShelfView {
  parts: ShelfCard[];
  updates: ShelfUpdate[];
  waiting: ShelfWaiting[];
}

export type ShelfClash =
  | { kind: "list"; key: string; name: string; suggested: string }
  | { kind: "rule"; key: string; suggested: string }
  | { kind: "session"; title: string }
  | { kind: "exact_answer"; question: string };

export type ShelfClashChoice =
  | { kind: "list"; key: string; as: string }
  | { kind: "rule"; key: string; as: string }
  | { kind: "session"; replace: true }
  | { kind: "exact_answer"; question: string; skip: true };

export interface ShelfPartBody {
  title: string;
  description: string;
  body:
    | { kind: "list"; lists: { key: string; name: string; fields: { label: string }[] }[] }
    | { kind: "steps"; script: { title?: string; steps?: unknown[] } }
    | { kind: "rule"; rules: { key: string }[] }
    | { kind: "exact_answers"; answers: { question: string; answers: { en?: string } }[] }
    | { kind: "helper"; helper: string };
}

export interface ShelfPreview {
  part: { id: string; title: string; kind: ShelfPartKind; version: number };
  body: ShelfPartBody;
  clashes: ShelfClash[];
  waitsForPublish: boolean;
  needsAnswers: boolean;
  /** FX20 D1: what the bot will be able to do with each list it adds. */
  abilities?: { list: string; name: string; purpose: "fills" | "looks_up" | "staff_only" }[];
}

export type ShelfAddResult =
  | { status: "clashes"; clashes: ShelfClash[] }
  | { status: "problems"; problems: { path: string; message: string }[] }
  | { status: "waiting" | "added"; title: string; useId: string | null };

const base = (id: string) => `/v1/chatbots/${encodeURIComponent(id)}/shelf`;
const tag = (id: string) => ({ type: TAG_TYPES.BOT_DRAFT, id: `shelf:${id}` });

export const shelfApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getShelf: builder.query<ShelfView, string>({
      query: id => ({ url: base(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [tag(id)],
    }),
    getShelfPart: builder.query<ShelfPreview, { chatbotId: string; partId: string }>({
      query: ({ chatbotId, partId }) => ({
        url: `${base(chatbotId)}/parts/${encodeURIComponent(partId)}`,
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { chatbotId }) => [tag(chatbotId)],
    }),
    addShelfPart: builder.mutation<
      ShelfAddResult,
      {
        chatbotId: string;
        partId: string;
        choices?: ShelfClashChoice[];
        answers?: Record<string, string>;
      }
    >({
      query: ({ chatbotId, partId, choices, answers }) => ({
        url: `${base(chatbotId)}/parts/${encodeURIComponent(partId)}/add`,
        method: HttpMethod.POST,
        body: { choices, answers },
      }),
      // The waiting list, the checklist and the bot's parts all move.
      invalidatesTags: (_r, _e, { chatbotId }) => [
        tag(chatbotId),
        TAG_TYPES.BOT_DRAFT,
        TAG_TYPES.CHECKLIST,
      ],
    }),
    takeBackShelfPart: builder.mutation<void, { chatbotId: string; index: number }>({
      query: ({ chatbotId, index }) => ({
        url: `${base(chatbotId)}/waiting/${index}`,
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        tag(chatbotId),
        TAG_TYPES.BOT_DRAFT,
        TAG_TYPES.CHECKLIST,
      ],
    }),
    getShelfSavable: builder.query<ShelfSavable, string>({
      query: id => ({ url: `${base(id)}/savable`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [tag(id)],
    }),
    saveShelfPart: builder.mutation<
      { part: ShelfCard | null; problems: { path: string; message: string }[] },
      {
        chatbotId: string;
        kind: "list" | "steps" | "rule" | "exact_answers";
        key?: string;
        title?: string;
      }
    >({
      query: ({ chatbotId, ...body }) => ({
        url: `${base(chatbotId)}/save`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [tag(chatbotId)],
    }),
    suggestShelfPart: builder.mutation<unknown, { chatbotId: string; partId: string }>({
      query: ({ chatbotId, partId }) => ({
        url: `${base(chatbotId)}/parts/${encodeURIComponent(partId)}/suggest`,
        method: HttpMethod.POST,
        body: {},
      }),
    }),
  }),
});

export const {
  useGetShelfQuery,
  useGetShelfPartQuery,
  useAddShelfPartMutation,
  useTakeBackShelfPartMutation,
  useGetShelfSavableQuery,
  useSaveShelfPartMutation,
  useSuggestShelfPartMutation,
} = shelfApi;

/** MESH5: the staff shelf (`v1/staff/shelf`). Ally staff only; 404 while the shelf is off. */
export type ShelfStatus = "draft" | "awaiting_review" | "published" | "retired";

export interface StaffShelfPart {
  id: string;
  kind: ShelfPartKind;
  key: string;
  title: string;
  description: string;
  status: ShelfStatus;
  needsClinician: boolean;
  clinicianSignedName: string | null;
  clinicianSignedAt: string | null;
  currentVersion: number;
}

export interface StaffShelfSuggestion {
  id: string;
  partId: string;
  version: number;
  body: ShelfPartBody;
  status: "waiting" | "accepted" | "declined";
  note: string | null;
  suggestedAt: string;
}

const STAFF = "/v1/staff/shelf";
const staffTag = { type: TAG_TYPES.BOT_DRAFT, id: "staff-shelf" } as const;

export const staffShelfApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getStaffShelfParts: builder.query<StaffShelfPart[], void>({
      query: () => ({ url: `${STAFF}/parts`, method: HttpMethod.GET }),
      providesTags: [staffTag],
    }),
    seedStaffShelf: builder.mutation<{ added: number }, void>({
      query: () => ({ url: `${STAFF}/seed`, method: HttpMethod.POST, body: {} }),
      invalidatesTags: [staffTag],
    }),
    signOffShelfPart: builder.mutation<StaffShelfPart, string>({
      query: id => ({
        url: `${STAFF}/parts/${encodeURIComponent(id)}/sign-off`,
        method: HttpMethod.POST,
        body: {},
      }),
      invalidatesTags: [staffTag],
    }),
    retireShelfPart: builder.mutation<{ ok: true }, string>({
      query: id => ({
        url: `${STAFF}/parts/${encodeURIComponent(id)}/retire`,
        method: HttpMethod.POST,
        body: {},
      }),
      invalidatesTags: [staffTag],
    }),
    getStaffShelfSuggestions: builder.query<StaffShelfSuggestion[], void>({
      query: () => ({ url: `${STAFF}/suggestions`, method: HttpMethod.GET }),
      providesTags: [staffTag],
    }),
    decideShelfSuggestion: builder.mutation<
      unknown,
      { id: string; accept: boolean; needsClinician?: boolean; note?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `${STAFF}/suggestions/${encodeURIComponent(id)}/decide`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [staffTag],
    }),
  }),
});

export const {
  useGetStaffShelfPartsQuery,
  useSeedStaffShelfMutation,
  useSignOffShelfPartMutation,
  useRetireShelfPartMutation,
  useGetStaffShelfSuggestionsQuery,
  useDecideShelfSuggestionMutation,
} = staffShelfApi;
