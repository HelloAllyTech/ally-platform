import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import {
  AssistantHomeView,
  BotImageKind,
  BotImageView,
  MediaDocumentChoice,
  MediaItemView,
  MediaLibraryView,
  MediaLinks,
  MediaPatch,
  MediaTryResult,
  BotPageBrand,
  BotPageView,
  Chatbot,
  ChatbotDocumentDetail,
  ChatbotDocumentRow,
  ChatbotSettingsOverride,
  ChatbotSettingsView,
  ChatbotStatus,
  Connector,
  CreateChatbotUploadUrlRequest,
  CreateKbUploadUrlResponse,
  CreatePrivateChatbotDocumentRequest,
  GetChatbotsResponse,
  HomeFact,
  HomeFieldName,
  HomeFieldState,
  HomeList,
  HomeListChange,
  HowItWorks,
  HomeListName,
  HomeSafety,
  RuleChange,
  TestChatbotRequest,
  TestChatbotResponse,
  UpdateChatbotDocumentRequest,
  UpdateChatbotRequest,
  ChatbotStats,
} from "@types";

import { baseAPI } from "./baseApi";

/**
 * Chatbots and connectors.
 *
 * Every change to one bot invalidates its detail and the list, because the list cards carry
 * counts (documents, people, connectors) the detail tabs change. Connector moves invalidate both
 * bots' views and the WhatsApp numbers, whose cards show which bot they serve.
 */
const documentTag = (id: string, documentId: string) => `${id}:document:${documentId}`;
const botTags = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id }, TAG_TYPES.CHATBOTS];

export const chatbotsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getChatbots: builder.query<GetChatbotsResponse, void>({
      query: () => ({ url: ApiEndpoints.CHATBOTS.LIST, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.CHATBOTS],
    }),

    /** Removed assistants, most recent first: read-only. */
    getArchivedChatbots: builder.query<{ chatbots: Chatbot[] }, void>({
      query: () => ({ url: ApiEndpoints.CHATBOTS.ARCHIVED, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.CHATBOTS],
    }),

    /** A removed assistant back, paused; its channels are reconnected by hand. */
    restoreChatbot: builder.mutation<Chatbot, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.RESTORE(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => botTags(id),
    }),

    getChatbot: builder.query<Chatbot, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.BY_ID(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id }],
    }),

    updateChatbot: builder.mutation<Chatbot, UpdateChatbotRequest>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.BY_ID(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => botTags(id),
    }),

    setChatbotStatus: builder.mutation<Chatbot, { id: string; status: ChatbotStatus }>({
      query: ({ id, status }) => ({
        url: ApiEndpoints.CHATBOTS.STATUS(id),
        method: HttpMethod.PATCH,
        body: { status },
      }),
      // Going live turns its page on too (one switch), so the page and the home refresh.
      invalidatesTags: (_r, _e, { id }) => [
        ...botTags(id),
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:page` },
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:home` },
      ],
    }),

    archiveChatbot: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.ARCHIVE(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.CHATBOTS, TAG_TYPES.CONNECTORS, TAG_TYPES.WHATSAPP_BOT_NUMBERS],
    }),

    getChatbotSettings: builder.query<ChatbotSettingsView, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.SETTINGS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id }],
    }),

    updateChatbotSettings: builder.mutation<
      ChatbotSettingsView,
      { id: string; settings: ChatbotSettingsOverride }
    >({
      query: ({ id, settings }) => ({
        url: ApiEndpoints.CHATBOTS.SETTINGS(id),
        method: HttpMethod.PUT,
        body: { settings },
      }),
      invalidatesTags: (_r, _e, { id }) => botTags(id),
    }),

    getChatbotDocuments: builder.query<ChatbotDocumentRow[], string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.DOCUMENTS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id }],
    }),

    /** Presign a file for one of the chatbot's own documents; the browser PUTs it there. */
    createChatbotDocumentUploadUrl: builder.mutation<
      CreateKbUploadUrlResponse,
      CreateChatbotUploadUrlRequest
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.DOCUMENT_UPLOAD_URL(id),
        method: HttpMethod.POST,
        body,
      }),
    }),

    /** A document only this chatbot sees: attached and queued for indexing. Returns its list. */
    createPrivateChatbotDocument: builder.mutation<
      ChatbotDocumentRow[],
      CreatePrivateChatbotDocumentRequest
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.PRIVATE_DOCUMENTS(id),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => botTags(id),
    }),

    /** One document on this chatbot, with its text. */
    getChatbotDocument: builder.query<ChatbotDocumentDetail, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: ApiEndpoints.CHATBOTS.DOCUMENT_BY_ID(id, documentId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id, documentId }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: documentTag(id, documentId) },
      ],
    }),

    /** Edits one of the chatbot's own documents; a changed text queues it for training again. */
    updateChatbotDocument: builder.mutation<ChatbotDocumentDetail, UpdateChatbotDocumentRequest>({
      query: ({ id, documentId, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.DOCUMENT_BY_ID(id, documentId),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (_r, _e, { id, documentId }) => [
        ...botTags(id),
        { type: TAG_TYPES.CHATBOT_DETAIL, id: documentTag(id, documentId) },
      ],
    }),

    // ── assistant home (chunk 20d) ───────────────────────────────────────

    /** UX2: the assistant's checklist, the spine of its home. */
    getAssistantChecklist: builder.query<AssistantChecklist, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.CHECKLIST(id), method: HttpMethod.GET }),
      // UX3 (U15): also the checklist tag, which any change refreshes (store/checklistRefresh).
      providesTags: (_r, _e, id) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:checklist` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    /** UX3 (U12, U14): the list cards' "3 of 13 done" and first problem; at most 50 ids. */
    getChecklistSummaries: builder.query<AssistantChecklistSummary[], string[]>({
      query: ids => ({
        url: ApiEndpoints.CHATBOTS.CHECKLIST_SUMMARIES,
        method: HttpMethod.GET,
        params: { ids: ids.slice(0, 50).join(",") },
      }),
      providesTags: [TAG_TYPES.CHECKLIST, TAG_TYPES.CHATBOTS],
    }),

    /** UX2 (§3): Your answers. */
    getAssistantAnswers: builder.query<
      {
        template: string | null;
        /** UX2 (§9): organisations or businesses. */
        templateGroup?: "organisations" | "businesses" | null;
        answers: AssistantAnswer[];
      },
      string
    >({
      query: id => ({ url: ApiEndpoints.CHATBOTS.ANSWERS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:answers` }],
    }),

    /**
     * UX3: the owner copied or shared the link, or said what it learned looks right. The answer is
     * the checklist itself, written straight into its cache.
     */
    markChecklist: builder.mutation<
      AssistantChecklist,
      { id: string; mark: "shared" | "learned_checked" }
    >({
      query: ({ id, mark }) => ({
        url: ApiEndpoints.CHATBOTS.CHECKLIST_MARK(id),
        method: HttpMethod.POST,
        body: { mark },
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(chatbotsApi.util.upsertQueryData("getAssistantChecklist", id, data));
        } catch {
          // Nothing to tell: the owner's action (copying, sharing) already happened.
        }
      },
    }),

    /** UX3 (U6): forget a website that couldn't be reached (nothing was read from it). */
    forgetFailedSite: builder.mutation<{ forgotten: boolean }, string>({
      query: id => ({
        url: ApiEndpoints.CHATBOTS.SOURCE_FORGET_FAILED(id),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, id) => [...botTags(id), TAG_TYPES.BOT_DRAFT],
    }),

    /** UX3 (U2): a written answer to a setup question that was skipped. */
    answerLater: builder.mutation<{ key: string }, { id: string; key: string; answer: string }>({
      query: ({ id, key, answer }) => ({
        url: ApiEndpoints.CHATBOTS.ANSWER(id, key),
        method: HttpMethod.PUT,
        body: { answer },
      }),
      invalidatesTags: (r, _e, { id }) =>
        r
          ? [
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:answers` },
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:checklist` },
              // Its notes changed: what it knows.
              { type: TAG_TYPES.CHATBOT_DETAIL, id },
            ]
          : [],
    }),

    previewAnswerRows: builder.mutation<AnswerRowsPreview, { id: string; key: string }>({
      query: ({ id, key }) => ({
        url: ApiEndpoints.CHATBOTS.ANSWER_ROWS(id, key),
        method: HttpMethod.POST,
      }),
    }),

    addAnswerRows: builder.mutation<
      { added: number; list: string; listName: string },
      { id: string; key: string; rows: Record<string, unknown>[] }
    >({
      query: ({ id, key, rows }) => ({
        url: ApiEndpoints.CHATBOTS.ANSWER_ROWS_ADD(id, key),
        method: HttpMethod.POST,
        body: { rows },
      }),
      invalidatesTags: (r, _e, { id }) =>
        r
          ? [
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:answers` },
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:checklist` },
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:lists` },
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:lists:${r.list}` },
            ]
          : [],
    }),

    getAssistantHome: builder.query<AssistantHomeView, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.HOME(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:home` }],
    }),

    /**
     * Save one field. A save based on a value that changed since is refused (409, with what it
     * says now). A saved value goes straight into the cached home, so other fields being edited
     * keep their versions; the bot and its page are refetched for the screens that show them.
     */
    saveHomeField: builder.mutation<
      { field: HomeFieldName } & HomeFieldState<unknown>,
      { id: string; field: HomeFieldName; value: unknown; version: string }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.HOME(id),
        method: HttpMethod.PATCH,
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatbotsApi.util.updateQueryData("getAssistantHome", id, home => {
              (home.fields as Record<string, HomeFieldState<unknown>>)[data.field] = {
                value: data.value,
                version: data.version,
              };
            }),
          );
        } catch {
          // The caller shows the refusal.
        }
      },
      invalidatesTags: (r, _e, { id, field }) =>
        r
          ? [
              ...botTags(id),
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:page` },
              // The History and How it works show the change (chunk 20d-2).
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:history` },
              { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:how` },
              // RX1 K3: the Inbox's memory panel says whether memory is on; it reads again.
              ...(field === "memory" ? [TAG_TYPES.INBOX] : []),
            ]
          : [],
    }),

    /** "How it works": everything the assistant follows, from the runtime (chunk 20d-2). */
    getHowItWorks: builder.query<HowItWorks, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.HOW_IT_WORKS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:how` }],
    }),

    /** The Overview's numbers over the last 7 or 30 days (chunk 20d-2). */
    getHomeNumbers: builder.query<ChatbotStats & { days: 7 | 30 }, { id: string; days: 7 | 30 }>({
      query: ({ id, days }) => ({
        url: ApiEndpoints.CHATBOTS.HOME_NUMBERS(id, days),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id, days }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:numbers:${days}` },
      ],
    }),

    /** One of the home's lists with its version (chunk 20d-2). */
    getHomeList: builder.query<HomeList<HomeListName>, { id: string; list: HomeListName }>({
      query: ({ id, list }) => ({
        url: ApiEndpoints.CHATBOTS.HOME_LIST(id, list),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id, list }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:list:${list}` },
      ],
    }),

    /**
     * One add, edit or remove on a home list, with the version it was based on. A change based on
     * a list that changed since is refused (409, with the list as it is now). The new list goes
     * straight into the cache.
     */
    changeHomeList: builder.mutation<
      HomeList<HomeListName>,
      { id: string; list: HomeListName; version: string; change: HomeListChange }
    >({
      query: ({ id, list, version, change }) => ({
        url: ApiEndpoints.CHATBOTS.HOME_LIST(id, list),
        method: HttpMethod.PATCH,
        body: { ...change, version },
      }),
      async onQueryStarted({ id, list }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatbotsApi.util.updateQueryData("getHomeList", { id, list }, current => {
              current.items = data.items;
              current.version = data.version;
            }),
          );
        } catch {
          // The caller shows the refusal.
        }
      },
      // The bot (its team, documents) shows elsewhere too.
      invalidatesTags: (r, _e, { id }) => (r ? botTags(id) : []),
    }),

    /** Q3-fast: the owner corrects the safety pack; a less strict one needs a reason. */
    changeSafetyPack: builder.mutation<HomeSafety, { id: string; pack: string; reason?: string }>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.SAFETY_PACK(id),
        method: HttpMethod.PUT,
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatbotsApi.util.updateQueryData("getAssistantHome", id, home => {
              home.safety = { ...home.safety, ...data };
            }),
          );
        } catch {
          // The caller shows the refusal.
        }
      },
      // The crisis reply and How it works follow the pack.
      invalidatesTags: (r, _e, { id }) => (r ? botTags(id) : []),
    }),

    changeOwnRule: builder.mutation<HomeSafety, { id: string; version: string } & RuleChange>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.RULES(id),
        method: HttpMethod.PATCH,
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatbotsApi.util.updateQueryData("getAssistantHome", id, home => {
              home.safety = data;
            }),
          );
        } catch {
          // The caller shows the refusal.
        }
      },
    }),

    correctFact: builder.mutation<
      { fact: HomeFact; appliedTo: "page" | "notes" },
      { id: string; factId: string; text: string; version: string }
    >({
      query: ({ id, factId, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.FACT_CORRECTION(id, factId),
        method: HttpMethod.POST,
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatbotsApi.util.updateQueryData("getAssistantHome", id, home => {
              home.facts = home.facts.map(f => (f.id === data.fact.id ? data.fact : f));
            }),
          );
        } catch {
          // The caller shows the refusal.
        }
      },
      // The page document changed, and the notes may be new.
      invalidatesTags: (r, _e, { id }) => (r ? botTags(id) : []),
    }),

    // ── bot page (chunk 12b) ─────────────────────────────────────────────

    getBotPage: builder.query<BotPageView, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.PAGE(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:page` }],
    }),

    // ── bot page look and images (chunk 20d) ─────────────────────────────

    updateBotPageBrand: builder.mutation<
      BotPageView,
      { id: string } & Partial<Omit<BotPageBrand, "accentContrast">> & {
          welcome?: string;
          /** CP1: the website bubble's position and words. */
          bubblePosition?: "left" | "right";
          bubbleLabel?: string;
        }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.PAGE_BRAND(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:page` }],
    }),

    getChatbotTeamNames: builder.query<{ names: string[] }, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.TEAM_NAMES(id), method: HttpMethod.GET }),
    }),

    getBotImages: builder.query<BotImageView[], string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.IMAGES(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:images` }],
    }),

    uploadBotImage: builder.mutation<
      BotImageView,
      { id: string; kind: BotImageKind; file: File; alt?: string }
    >({
      query: ({ id, kind, file, alt }) => {
        const body = new FormData();
        body.append("file", file);
        body.append("kind", kind);
        if (alt) body.append("alt", alt);
        return { url: ApiEndpoints.CHATBOTS.IMAGES(id), method: HttpMethod.POST, body };
      },
      invalidatesTags: (_r, _e, { id }) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:images` }],
    }),

    removeBotImage: builder.mutation<void, { id: string; imageId: string }>({
      query: ({ id, imageId }) => ({
        url: ApiEndpoints.CHATBOTS.IMAGE(id, imageId),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { id }) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:images` }],
    }),

    restoreBotImage: builder.mutation<BotImageView, { id: string; imageId: string }>({
      query: ({ id, imageId }) => ({
        url: ApiEndpoints.CHATBOTS.IMAGE_RESTORE(id, imageId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:images` }],
    }),

    // MM1: the media library. Every change also moves the header's "not published" count.
    getMediaLibrary: builder.query<MediaLibraryView, string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.MEDIA(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` }],
    }),

    uploadMedia: builder.mutation<MediaItemView, { id: string; file: File }>({
      query: ({ id, file }) => {
        const body = new FormData();
        body.append("file", file);
        return { url: ApiEndpoints.CHATBOTS.MEDIA(id), method: HttpMethod.POST, body };
      },
      invalidatesTags: (_r, _e, { id }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    getMediaDocuments: builder.query<MediaDocumentChoice[], string>({
      query: id => ({ url: ApiEndpoints.CHATBOTS.MEDIA_DOCUMENTS(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` }],
    }),

    addMediaFromDocument: builder.mutation<MediaItemView, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_FROM_DOCUMENT(id),
        method: HttpMethod.POST,
        body: { documentId },
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    updateMedia: builder.mutation<
      MediaItemView,
      { id: string; mediaId: string; patch: MediaPatch }
    >({
      query: ({ id, mediaId, patch }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_ITEM(id, mediaId),
        method: HttpMethod.PATCH,
        body: patch,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    removeMedia: builder.mutation<void, { id: string; mediaId: string }>({
      query: ({ id, mediaId }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_ITEM(id, mediaId),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    restoreMedia: builder.mutation<MediaItemView, { id: string; mediaId: string }>({
      query: ({ id, mediaId }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_RESTORE(id, mediaId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:media` },
        TAG_TYPES.CHECKLIST,
      ],
    }),

    getMediaLinks: builder.query<MediaLinks, { id: string; mediaId: string }>({
      query: ({ id, mediaId }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_LINKS(id, mediaId),
        method: HttpMethod.GET,
      }),
    }),

    tryMedia: builder.mutation<MediaTryResult, { id: string; mediaId: string; question: string }>({
      query: ({ id, mediaId, question }) => ({
        url: ApiEndpoints.CHATBOTS.MEDIA_TRY(id, mediaId),
        method: HttpMethod.POST,
        body: { question },
      }),
    }),

    testChatbot: builder.mutation<TestChatbotResponse, TestChatbotRequest>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.CHATBOTS.TEST(id),
        method: HttpMethod.POST,
        body,
      }),
      // The checklist's "Try it in Preview" step reads when the bot was last previewed.
      invalidatesTags: (_r, _e, { id }) => botTags(id),
    }),

    bindConnector: builder.mutation<Connector, { id: string; chatbotId: string | null }>({
      query: ({ id, chatbotId }) => ({
        url: ApiEndpoints.CHATBOTS.CONNECTOR_BIND(id),
        method: HttpMethod.PATCH,
        body: { chatbotId },
      }),
      invalidatesTags: [
        TAG_TYPES.CONNECTORS,
        TAG_TYPES.CHATBOTS,
        TAG_TYPES.CHATBOT_DETAIL,
        TAG_TYPES.WHATSAPP_BOT_NUMBERS,
      ],
    }),
  }),
});

export const {
  useGetAssistantHomeQuery,
  useGetAssistantChecklistQuery,
  useGetAssistantAnswersQuery,
  usePreviewAnswerRowsMutation,
  useAddAnswerRowsMutation,
  useMarkChecklistMutation,
  useGetChecklistSummariesQuery,
  useForgetFailedSiteMutation,
  useAnswerLaterMutation,
  useSaveHomeFieldMutation,
  useChangeOwnRuleMutation,
  useChangeSafetyPackMutation,
  useGetHomeListQuery,
  useGetHowItWorksQuery,
  useGetHomeNumbersQuery,
  useChangeHomeListMutation,
  useCorrectFactMutation,
  useGetChatbotsQuery,
  useGetArchivedChatbotsQuery,
  useRestoreChatbotMutation,
  useGetChatbotQuery,
  useUpdateChatbotMutation,
  useSetChatbotStatusMutation,
  useArchiveChatbotMutation,
  useGetChatbotSettingsQuery,
  useUpdateChatbotSettingsMutation,
  useGetChatbotDocumentsQuery,
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
  useGetChatbotDocumentQuery,
  useUpdateChatbotDocumentMutation,
  useTestChatbotMutation,
  useBindConnectorMutation,
  useGetBotPageQuery,
  useUpdateBotPageBrandMutation,
  useGetBotImagesQuery,
  useGetMediaLibraryQuery,
  useGetMediaDocumentsQuery,
  useUploadMediaMutation,
  useAddMediaFromDocumentMutation,
  useUpdateMediaMutation,
  useRemoveMediaMutation,
  useRestoreMediaMutation,
  useLazyGetMediaLinksQuery,
  useTryMediaMutation,
  useGetChatbotTeamNamesQuery,
  useUploadBotImageMutation,
  useRemoveBotImageMutation,
  useRestoreBotImageMutation,
} = chatbotsApi;

/** UX2: ally-be `bot-draft/home/checklist.ts`. UX3: `noted` is done, with a note (amber). */
export type ChecklistState = "done" | "noted" | "needs" | "todo" | "failed" | "busy";
export type ChecklistStage = "about" | "understood" | "safe" | "practise" | "on";
export type ChecklistItemId =
  | "name"
  | "answers"
  | "sources"
  | "learned"
  | "lists"
  | "safety"
  | "safety_test"
  | "try_it"
  | "common_questions"
  | "turn_on"
  | "who"
  | "share"
  | "first_chat";

export interface AssistantChecklist {
  items: {
    id: ChecklistItemId;
    stage: ChecklistStage;
    state: ChecklistState;
    counts: Record<string, number | string[]>;
  }[];
  done: number;
  total: number;
  next: ChecklistItemId | null;
  ready: boolean;
  /** FX20 D4: everything that must be true before people chat is done; Turn on shows. */
  canTurnOn?: boolean;
}

/** UX3: ally-be `bot-draft/home/checklist.ts` `ChecklistSummary`. */
export interface AssistantChecklistSummary {
  id: string;
  done: number;
  total: number;
  next: ChecklistItemId | null;
  problem: AssistantChecklist["items"][number] | null;
}

/** UX2 (§3): ally-be `bot-draft/home/answers.ts`. */
export type AnswerBecame =
  | { kind: "entries"; list: string; listName: string; n: number }
  | { kind: "not_turned"; list: string; listName: string }
  | { kind: "fact" }
  | { kind: "options"; list: string; listName: string; n: number }
  | { kind: "field"; list: string; listName: string }
  | { kind: "helpline" }
  | { kind: "pack" }
  | { kind: "languages"; languages: string[] }
  | { kind: "list"; list: string; listName: string };

export interface AssistantAnswer {
  key: string;
  ask: string;
  kind: string;
  answer: string | boolean | string[] | null;
  became: AnswerBecame[];
  /** UX2 (P5): the list this answer can still be turned into entries of. */
  rows?: { list: string; listName: string };
}

/** UX2 (P5): an answer turned into entries, checked against the list, before anything is saved. */
export interface AnswerRowsPreview {
  list: string;
  listName: string;
  rows: { values: Record<string, unknown>; timeGuessed: boolean }[];
  refused: number;
  leftover: string;
}
