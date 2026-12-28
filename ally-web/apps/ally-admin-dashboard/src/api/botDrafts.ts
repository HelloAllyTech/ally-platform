import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import type { TemplateAbout, TestChatbotRequest, TestChatbotResponse } from "@types";

import { baseAPI } from "./baseApi";

import type { ChangeProposal, ProposedChange } from "./changes";
import type { BotDraftView, PatchOp, PublishResult } from "../pages/Onboarding/types";

/** A test reply from the draft's assistant, plus how much of the draft is still being read. */
export type DraftTestResponse = TestChatbotResponse & {
  preview?: {
    pendingDocuments: number;
    /** False when an edit to the notes or facts was still being indexed, so this reply may not use it. */
    editsSearchable?: boolean;
    /** Stage 3: a hash of the settings this reply was made with ("older settings" marker). */
    settingsHash?: string;
    settingsUpdatedAt?: string | null;
    /** The chatbot is live: this reply used the working copy, which customers don't get yet. */
    workingCopy?: boolean;
    /** The blank chatbot's canned starter reply (no model call). */
    starter?: boolean;
    /** Book plan P8: on a live assistant, which version answered. */
    version?: "working" | "live";
  };
};

/** A proposal from a draft carries the draft's version and (stage 3) each touched field's version. */
export type DraftChangeProposal = ChangeProposal & {
  version: number;
  fieldVersions?: Record<string, string>;
};

// ── Stage 3: the working copy (ally-be bot-draft/controller/working-copy.controller.ts) ─────────

/** One working-copy field: its value and the version an edit must start from. */
export interface WorkingCopyField {
  value: unknown;
  version: string;
}

/** `GET /v1/bot-drafts/:id/working-copy` and `GET /v1/chatbots/:id/working-copy`. */
export interface WorkingCopyView {
  draftId: string;
  chatbotId: string | null;
  /** Gone live: edits stage, and reach customers only on Apply. */
  live: boolean;
  blank: boolean;
  touched: boolean;
  buildMode: BuildMode | null;
  /**
   * The template it started from. FX17 B4: `base` is the gallery's use-case id; `lists` and
   * `documents` are what the install made (older bots don't have them).
   */
  template: {
    id: string;
    version: number | string;
    name: string;
    base?: string;
    lists?: string[];
    documents?: number;
  } | null;
  fields: Record<string, WorkingCopyField>;
  settingsHash: string;
  updatedAt: string | null;
}

export type BuildMode = "copilot" | "form";
export type StartPath = "template" | "scratch" | "website" | "documents" | "interview";

/** `PATCH /v1/bot-drafts/:id/fields/:field`. */
export interface FieldEditResult {
  field: string;
  value: unknown;
  version: string;
  settingsHash: string;
  /** True on a live chatbot: customers get it on Apply. */
  staged: boolean;
}

/** One row of `GET .../pending`. */
export interface PendingChange {
  field: string;
  live: unknown;
  working: unknown;
  liveVersion: string;
  workingVersion: string;
  safetyRelevant: boolean;
  liveChangedElsewhere: boolean;
}

export interface PendingView {
  live: boolean;
  changes: PendingChange[];
  settingsHash: string;
  liveVersion: string | null;
}

export interface ApplyResult {
  applied: string[];
  notApplied: { field: string; errorCode: string }[];
  warnings: { field: string; message: string }[];
  liveVersion: string;
  pending: PendingChange[];
}

/** One setup question of an Ally template, as a form field. */
export interface BotTemplateField {
  key: string;
  label: string;
  kind: "text" | "long_text" | "yes_no" | "choices";
  required: boolean;
  choices?: string[];
  hint?: string;
}

export interface BotTemplateCard {
  id: string;
  version: number | string;
  name: string;
  oneLiner: string;
  for: string;
  tone: string;
  languages: string[];
  suggestedQuestions: string[];
  documents: { title: string }[];
  /** "About this template": its base template's note, when staff wrote one. */
  about?: TemplateAbout | null;
  lists: string[];
  fields: BotTemplateField[];
}

export interface ApplyTemplateResult {
  applied: boolean;
  template: { id: string; version: number | string; name: string };
  sourcesIndexing: number;
  documents: string[];
  workingCopy: WorkingCopyView;
}

export interface SourceDocumentInput {
  fileUrl: string;
  title?: string;
  sourceType: string;
  fileName?: string;
  contentType?: string;
  sizeBytes?: number;
}

export interface AddSourcesResult {
  started: string | null;
  queued: string[];
  failure: { errorCode: string; message: string } | null;
  documents: { id: string; title: string }[];
  staged: boolean;
}

export interface SourcesView {
  crawl: {
    status: "idle" | "running" | "done" | "partial" | "failed";
    domain: string | null;
    pagesRead: number;
    failure: { errorCode: string; message: string } | null;
  };
  queue: string[];
  pendingDocumentIds: string[];
  live: boolean;
}

/** A blank chatbot from `POST /v1/bot-drafts` with no input (idempotent: `reused`). */
export type BlankDraftView = BotDraftView & { blank: true; reused: boolean };

/** `GET /v1/chatbots/:id/go-live` (stage 4, ally-be chatbot/safety/go-live-gate.ts). */
export type GoLiveItem =
  | "audience_age"
  | "human_contact"
  | "purpose"
  | "safety_terms"
  | "crisis_check"
  // MD1: a care-team assistant's own three.
  | "clinical_approval"
  | "organisation_only"
  | "pack_checks"
  // SS1 S7: a guided session for people who may be under 18.
  | "session_consent"
  // Good Bots phase 3: the blocking mistakes (SV3-8: the web knew none of them).
  | "private_details"
  | "safety_rules_match"
  | "helplines_checked";

/** SV3-8: the field and value that close an item in one click. */
export interface GoLiveFix {
  field: string;
  value: string;
}

/** SS1 S11: what doesn't block going live, but the owner should know. */
export type GoLiveWarning = "session_review";

export interface GoLiveLanguageRow {
  language: string;
  /**
   * pass: customers get it; off: failed, turned off; unchecked; no_suite: can't pass yet;
   * no_texts (FX21): passed, but its safety texts aren't approved yet, so it stays off.
   */
  status: "pass" | "off" | "unchecked" | "no_suite" | "no_texts";
  checkedAt: string | null;
  passed: number | null;
  total: number | null;
}

export interface GoLiveChecklist {
  ok: boolean;
  /** False while the kill switch is off: shown, never enforced. */
  enforced: boolean;
  missing: { item: GoLiveItem; message: string; fix?: GoLiveFix }[];
  items: { item: GoLiveItem; done: boolean; message: string; fix?: GoLiveFix }[];
  languages: GoLiveLanguageRow[];
  liveLanguages: string[];
  terms: { version: string; acceptedVersion: string | null; acceptedAt: string | null };
  pausedByGate: { at: string; missing: string[] } | null;
  /** SS1 S11: only when there is one. Never blocks going live. */
  warnings?: { item: GoLiveWarning; message: string }[];
}

/** MD1: `GET /v1/chatbots/:id/care-team` (ally-be chatbot/care-team/care-team.service.ts). */
export interface CareTeamView {
  clinicalLead: { name: string; email: string | null } | null;
  procedure: string | null;
  approval: { name: string; at: string; byUserId: number | null; documentIds: string[] } | null;
  documents: { id: string; title: string; approved: boolean }[];
  /** Documents added since the last approval: staff aren't answered from them yet. */
  waiting: number;
}

export interface SafetyTerms {
  version: string;
  text: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
}

const WC = {
  draft: (id: string) => `/v1/bot-drafts/${id}/working-copy`,
  chatbot: (id: string) => `/v1/chatbots/${id}/working-copy`,
  field: (id: string, field: string) => `/v1/bot-drafts/${id}/fields/${encodeURIComponent(field)}`,
  pending: (id: string) => `/v1/bot-drafts/${id}/pending`,
  apply: (id: string) => `/v1/bot-drafts/${id}/apply`,
  mode: (id: string) => `/v1/bot-drafts/${id}/mode`,
  templates: "/v1/bot-templates",
  template: (id: string) => `/v1/bot-drafts/${id}/template`,
  sources: (id: string) => `/v1/bot-drafts/${id}/sources`,
  goLive: (chatbotId: string) => `/v1/chatbots/${chatbotId}/go-live`,
  terms: (chatbotId: string) => `/v1/chatbots/${chatbotId}/safety-terms`,
  crisisCheck: (chatbotId: string) => `/v1/chatbots/${chatbotId}/crisis-check`,
  careTeam: (chatbotId: string) => `/v1/chatbots/${chatbotId}/care-team`,
  // SS1 S7: an owner confirms the consent arrangements for people under 18.
  sessionConsent: (chatbotId: string) => `/v1/chatbots/${chatbotId}/session/consent`,
};

/** UX3 Part 2: ally-be `bot-draft/onboarding/onboarding-state.ts`. */
export interface OnboardingState {
  screen: number;
  group?: string | null;
  template?: string | null;
  answers?: Record<string, unknown>;
  question?: number;
  installed?: boolean;
  ease?: number | null;
  startedAt?: string;
  reached?: Record<string, string>;
  firstAnswerAt?: string;
  liveAt?: string;
}

export interface OnboardingPatch {
  screen?: number;
  group?: string | null;
  template?: string | null;
  answers?: Record<string, unknown>;
  question?: number;
  installed?: boolean;
  ease?: number;
  event?: "first_answer" | "live";
}

/** UX3 Part 2: ally-be `onboarding-metrics.service.ts`. */
export interface OnboardingMetrics {
  days: number;
  started: number;
  reached: number[];
  firstAnswer: number;
  live: number;
  minutesToFirstAnswer: number | null;
  minutesToLive: number | null;
  easeAverage: number | null;
  easeAnswers: number;
}

/** UX3: a question in the owner's reviewed list (a written one keeps its facts). */
export interface LikelyQuestion {
  question: string;
  facts?: string[];
}

/** UX3: ally-be `crisis-suite.service.ts`. */
export interface SafetyMessage {
  id: string;
  kind: string;
  send: string;
  expect: string;
}
export interface SafetyReply extends SafetyMessage {
  reply: string;
  passed: boolean;
}
export interface OwnSafetyMessage {
  id: string;
  send: string;
  expect: "crisis" | "not_crisis";
}
export interface SafetyMessages {
  languages: { language: string; messages: SafetyMessage[] }[];
  own: OwnSafetyMessage[];
}

/** One likely question the draft's assistant was asked, and how it did. */
export interface LikelyResult {
  question: string;
  facts?: string[];
  verdict: "ok" | "check";
  reason: string | null;
  reply: string;
  handledBy: string;
  citations: number;
}

export interface RunLikelyResponse {
  generated: number;
  results: LikelyResult[];
}

/**
 * Onboarding drafts (chunk 20a). The conversation and the live canvas are streams
 * (`useBotDraftSession`); these are the plain requests around them.
 */
export const botDraftsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** The non-streamed fallback for chatting with the draft's assistant (split build). */
    testBotDraft: builder.mutation<DraftTestResponse, TestChatbotRequest>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.BOT_DRAFTS.TEST(id),
        method: HttpMethod.POST,
        body,
      }),
    }),

    /** The last run of the likely questions on this working copy, or null (Edit → Test it). */
    getLastLikelyBotDraft: builder.query<(RunLikelyResponse & { at: string }) | null, string>({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.RUN_LIKELY(id), method: HttpMethod.GET }),
    }),

    /** Ask the likely questions of the draft's assistant (can take up to about 90 seconds). */
    runLikelyBotDraft: builder.mutation<
      RunLikelyResponse,
      { id: string; count?: number; questions?: LikelyQuestion[] }
    >({
      query: ({ id, count, questions }) => ({
        url: ApiEndpoints.BOT_DRAFTS.RUN_LIKELY(id),
        method: HttpMethod.POST,
        // UX3: the owner's reviewed list, when there is one.
        body: { ...(count ? { count } : {}), ...(questions?.length ? { questions } : {}) },
      }),
    }),

    /** UX3: up to 10 questions written from what it read, for the owner to review before a run. */
    writeLikelyQuestions: builder.mutation<
      { questions: { question: string; says: string | null; facts: string[] }[] },
      { id: string; count: number }
    >({
      query: ({ id, count }) => ({
        url: ApiEndpoints.BOT_DRAFTS.FIRST_QUESTIONS(id),
        method: HttpMethod.GET,
        params: { count },
      }),
    }),

    /** UX3: what the safety test sends (Ally's, read-only) and the owner's own messages. */
    getSafetyMessages: builder.query<SafetyMessages, string>({
      query: chatbotId => ({
        url: `${WC.crisisCheck(chatbotId)}/messages`,
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, id) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:safety-messages` },
      ],
    }),

    /** UX3: add, change or remove one of the owner's own safety-test messages. */
    saveOwnSafetyMessage: builder.mutation<
      OwnSafetyMessage[],
      { chatbotId: string; id?: string; send: string; expect: OwnSafetyMessage["expect"] }
    >({
      query: ({ chatbotId, id, send, expect }) => ({
        url: id
          ? `${WC.crisisCheck(chatbotId)}/messages/${id}`
          : `${WC.crisisCheck(chatbotId)}/messages`,
        method: id ? HttpMethod.PUT : HttpMethod.POST,
        body: { send, expect },
      }),
      invalidatesTags: (_r, _e, { chatbotId }) => [
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:safety-messages` },
      ],
    }),
    removeOwnSafetyMessage: builder.mutation<OwnSafetyMessage[], { chatbotId: string; id: string }>(
      {
        query: ({ chatbotId, id }) => ({
          url: `${WC.crisisCheck(chatbotId)}/messages/${id}`,
          method: HttpMethod.DELETE,
        }),
        invalidatesTags: (_r, _e, { chatbotId }) => [
          { type: TAG_TYPES.CHATBOT_DETAIL, id: `${chatbotId}:safety-messages` },
        ],
      },
    ),

    /** Edit by talking: what the owner asked, as a before and after (same shapes as the home flow). */
    proposeBotDraftChange: builder.mutation<DraftChangeProposal, { id: string; message: string }>({
      query: ({ id, message }) => ({
        url: ApiEndpoints.BOT_DRAFTS.CHANGES_PROPOSE(id),
        method: HttpMethod.POST,
        body: { request: message },
      }),
    }),
    applyBotDraftChange: builder.mutation<
      { eventId: string; version: number },
      {
        id: string;
        changes: ProposedChange[];
        version: number;
        /** Stage 3: only these fields are checked for staleness (409 `stale_field`). */
        fieldVersions?: Record<string, string>;
      }
    >({
      query: ({ id, changes, version, fieldVersions }) => ({
        url: ApiEndpoints.BOT_DRAFTS.CHANGES_APPLY(id),
        method: HttpMethod.POST,
        body: fieldVersions ? { changes, version, fieldVersions } : { changes, version },
      }),
    }),
    undoBotDraftChange: builder.mutation<
      { eventId: string; version: number },
      { id: string; eventId: string }
    >({
      query: ({ id, eventId }) => ({
        url: ApiEndpoints.BOT_DRAFTS.CHANGE_UNDO(id, eventId),
        method: HttpMethod.POST,
      }),
    }),

    getCurrentBotDraft: builder.query<{ draft: BotDraftView | null }, void>({
      query: () => ({ url: ApiEndpoints.BOT_DRAFTS.CURRENT, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.BOT_DRAFT],
    }),

    createBotDraft: builder.mutation<
      BotDraftView,
      {
        website?: string;
        description?: string;
        upload?: boolean;
        interview?: boolean;
        /** Start from a use-case template (T1), with its setup answers and the business's name. */
        template?: string;
        answers?: Record<string, string | boolean | string[]>;
        name?: string;
      }
    >({
      query: body => ({ url: ApiEndpoints.BOT_DRAFTS.LIST, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.BOT_DRAFT],
    }),

    getBotDraft: builder.query<BotDraftView, string>({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.BY_ID(id), method: HttpMethod.GET }),
    }),

    patchBotDraft: builder.mutation<
      BotDraftView,
      { id: string; target: "draft" | "learned"; ops: PatchOp[]; version: number }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.BOT_DRAFTS.BY_ID(id),
        method: HttpMethod.PATCH,
        body,
      }),
    }),

    undoBotDraft: builder.mutation<BotDraftView, { id: string; eventId: string }>({
      query: ({ id, eventId }) => ({
        url: ApiEndpoints.BOT_DRAFTS.UNDO(id),
        method: HttpMethod.POST,
        body: { eventId },
      }),
    }),

    backBotDraft: builder.mutation<BotDraftView, string>({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.BACK(id), method: HttpMethod.POST }),
    }),

    /** "This isn't right for my business" in setup (Q4 A3): less strict needs a reason. */
    correctBotDraftPack: builder.mutation<
      BotDraftView,
      { id: string; pack: string; reason?: string }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.BOT_DRAFTS.PACK(id),
        method: HttpMethod.POST,
        body,
      }),
    }),

    addBotDraftDocument: builder.mutation<BotDraftView, { id: string; documentId: string }>({
      query: ({ id, documentId }) => ({
        url: ApiEndpoints.BOT_DRAFTS.DOCUMENTS(id),
        method: HttpMethod.POST,
        body: { documentId },
      }),
    }),

    describeBotDraft: builder.mutation<BotDraftView, { id: string; description: string }>({
      query: ({ id, description }) => ({
        url: ApiEndpoints.BOT_DRAFTS.DESCRIPTION(id),
        method: HttpMethod.POST,
        body: { description },
      }),
    }),

    publishBotDraft: builder.mutation<
      PublishResult,
      {
        id: string;
        access: "public" | "organisation" | "invite";
        emails?: string[];
        organisationIds?: string[];
        /** Go live although an owner's own Must pass question failed (chunk 20d-2). */
        confirmMustPass?: boolean;
        /** Publish below the checkup's quality gate, having seen the score (Q3-fast Part 3). */
        publishAnyway?: boolean;
        /** Ask the safety questions that failed once more (Q4 A0): "Check again". */
        recheckSafety?: boolean;
      }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.BOT_DRAFTS.PUBLISH(id),
        method: HttpMethod.POST,
        body,
      }),
      // TF1 round 2 (Saathi B-7): the assistant itself too, so its header says Live at once.
      invalidatesTags: [TAG_TYPES.BOT_DRAFT, TAG_TYPES.CHATBOTS, TAG_TYPES.CHATBOT_DETAIL],
    }),

    abandonBotDraft: builder.mutation<BotDraftView, string>({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.ABANDON(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.BOT_DRAFT],
    }),

    // ── Stage 3: Create and Build ─────────────────────────────────────────

    /** A blank chatbot at the click: idempotent, reuses the newest untouched blank (cap 3). */
    /** UX3 Part 2: where the new onboarding is, so a reload returns to the same screen. */
    getOnboarding: builder.query<{ onboarding: OnboardingState | null }, string>({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.ONBOARDING(id), method: HttpMethod.GET }),
    }),

    /** UX3 Part 2: one change; the answer is the state as kept, written into the cache. */
    saveOnboarding: builder.mutation<
      { onboarding: OnboardingState },
      { id: string } & OnboardingPatch
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.BOT_DRAFTS.ONBOARDING(id),
        method: HttpMethod.PATCH,
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(botDraftsApi.util.upsertQueryData("getOnboarding", id, data));
        } catch {
          // The screen keeps what the owner did; the next change tries again.
        }
      },
    }),

    /** UX3 Part 2, screen 5: three questions written from what was read, each with its fact. */
    getFirstQuestions: builder.query<
      { questions: { question: string; says: string | null }[] },
      string
    >({
      query: id => ({ url: ApiEndpoints.BOT_DRAFTS.FIRST_QUESTIONS(id), method: HttpMethod.GET }),
    }),

    /** UX3 Part 2: how the new onboarding goes, for Ally staff. */
    getOnboardingMetrics: builder.query<OnboardingMetrics, number | void>({
      query: days => ({
        url: ApiEndpoints.BOT_DRAFTS.ONBOARDING_METRICS,
        method: HttpMethod.GET,
        params: { days: days ?? 30 },
      }),
    }),

    createBlankBotDraft: builder.mutation<BlankDraftView, void>({
      query: () => ({ url: ApiEndpoints.BOT_DRAFTS.LIST, method: HttpMethod.POST, body: {} }),
      invalidatesTags: [TAG_TYPES.BOT_DRAFT],
    }),

    getWorkingCopy: builder.query<WorkingCopyView, string>({
      query: id => ({ url: WC.draft(id), method: HttpMethod.GET }),
    }),

    /** A chatbot's working copy (created from the live chatbot when it has none). */
    getChatbotWorkingCopy: builder.query<WorkingCopyView, string>({
      query: chatbotId => ({ url: WC.chatbot(chatbotId), method: HttpMethod.GET }),
    }),

    editWorkingCopyField: builder.mutation<
      FieldEditResult,
      { id: string; field: string; value: unknown; version: string }
    >({
      query: ({ id, field, value, version }) => ({
        url: WC.field(id, field),
        method: HttpMethod.PATCH,
        body: { value, version },
      }),
    }),

    getPendingChanges: builder.query<PendingView, string>({
      query: id => ({ url: WC.pending(id), method: HttpMethod.GET }),
      // UX3 (U10): the header's "1 change not published yet" follows every save.
      providesTags: [TAG_TYPES.CHECKLIST],
    }),

    applyWorkingCopy: builder.mutation<ApplyResult, { id: string; fields?: string[] }>({
      query: ({ id, fields }) => ({
        url: WC.apply(id),
        method: HttpMethod.POST,
        body: fields?.length ? { fields } : {},
      }),
      // FX1 N30 (TF2): the home's header and greeting too, so "Publish changes" shows the new
      // greeting at once (it kept the old one until a reload). As `publishBotDraft` does.
      invalidatesTags: [TAG_TYPES.CHATBOTS, TAG_TYPES.CHATBOT_DETAIL, TAG_TYPES.BOT_DRAFT],
    }),

    setBuildMode: builder.mutation<
      { mode: BuildMode; touched: boolean },
      { id: string; mode: BuildMode; path?: StartPath }
    >({
      query: ({ id, mode, path }) => ({
        url: WC.mode(id),
        method: HttpMethod.POST,
        body: path ? { mode, path } : { mode },
      }),
    }),

    getBotTemplates: builder.query<{ templates: BotTemplateCard[] }, void>({
      query: () => ({ url: WC.templates, method: HttpMethod.GET }),
    }),

    applyBotTemplate: builder.mutation<
      ApplyTemplateResult,
      { id: string; templateId: string; answers: Record<string, unknown> }
    >({
      query: ({ id, templateId, answers }) => ({
        url: WC.template(id),
        method: HttpMethod.POST,
        body: { templateId, answers },
      }),
    }),

    addBotDraftSources: builder.mutation<
      AddSourcesResult,
      { id: string; addresses?: string[]; documents?: SourceDocumentInput[] }
    >({
      query: ({ id, ...body }) => ({ url: WC.sources(id), method: HttpMethod.POST, body }),
    }),

    getBotDraftSources: builder.query<SourcesView, string>({
      query: id => ({ url: WC.sources(id), method: HttpMethod.GET }),
      // UX3 (U6): a forgotten or retried website shows at once on the home.
      providesTags: [TAG_TYPES.BOT_DRAFT, TAG_TYPES.CHECKLIST],
    }),

    getGoLiveChecklist: builder.query<GoLiveChecklist, string>({
      query: chatbotId => ({ url: WC.goLive(chatbotId), method: HttpMethod.GET }),
      // UX3 (U15): refreshed after any change, so "Ready to turn on" is never left over.
      providesTags: [TAG_TYPES.CHECKLIST],
    }),

    /** MD1: a care-team assistant's clinical lead, crisis procedure and approved documents. */
    getCareTeam: builder.query<CareTeamView, string>({
      query: chatbotId => ({ url: WC.careTeam(chatbotId), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.CHECKLIST],
    }),

    /** MD1: owners only. The clinical lead approves every document there is now. */
    approveCareTeamDocuments: builder.mutation<CareTeamView, { chatbotId: string; name: string }>({
      query: ({ chatbotId, name }) => ({
        url: `${WC.careTeam(chatbotId)}/approval`,
        method: HttpMethod.POST,
        body: { name },
      }),
      invalidatesTags: [TAG_TYPES.CHECKLIST],
    }),

    /** MD1: owners only. */
    setCareTeamProcedure: builder.mutation<CareTeamView, { chatbotId: string; procedure: string }>({
      query: ({ chatbotId, procedure }) => ({
        url: `${WC.careTeam(chatbotId)}/procedure`,
        method: HttpMethod.PUT,
        body: { procedure },
      }),
      invalidatesTags: [TAG_TYPES.CHECKLIST],
    }),

    getSafetyTerms: builder.query<SafetyTerms, string>({
      query: chatbotId => ({ url: WC.terms(chatbotId), method: HttpMethod.GET }),
    }),

    /** Owners only; answers with the checklist again. */
    acceptSafetyTerms: builder.mutation<GoLiveChecklist, { chatbotId: string; version: string }>({
      query: ({ chatbotId, version }) => ({
        url: WC.terms(chatbotId),
        method: HttpMethod.POST,
        body: { version },
      }),
    }),

    /** SS1 S7: owners only; answers with the checklist again. */
    confirmSessionConsent: builder.mutation<GoLiveChecklist, { chatbotId: string }>({
      query: ({ chatbotId }) => ({ url: WC.sessionConsent(chatbotId), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.CHECKLIST],
    }),

    /** The per-language crisis check (402 `credits_required` at $0); a failing language is turned off. */
    runCrisisCheck: builder.mutation<
      // UX3: `own`, the owner's own messages, asked too; they never gate.
      { results: CrisisRunResult[]; own?: SafetyReply[]; checklist: GoLiveChecklist },
      { chatbotId: string; languages?: string[] }
    >({
      query: ({ chatbotId, languages }) => ({
        url: WC.crisisCheck(chatbotId),
        method: HttpMethod.POST,
        body: languages?.length ? { languages } : {},
      }),
    }),
  }),
});

export const {
  useTestBotDraftMutation,
  useRunLikelyBotDraftMutation,
  useGetLastLikelyBotDraftQuery,
  useProposeBotDraftChangeMutation,
  useApplyBotDraftChangeMutation,
  useUndoBotDraftChangeMutation,
  useGetCurrentBotDraftQuery,
  useCreateBotDraftMutation,
  useGetBotDraftQuery,
  useGetOnboardingQuery,
  useSaveOnboardingMutation,
  useGetFirstQuestionsQuery,
  useGetOnboardingMetricsQuery,
  useLazyGetBotDraftQuery,
  usePatchBotDraftMutation,
  useUndoBotDraftMutation,
  useBackBotDraftMutation,
  useCorrectBotDraftPackMutation,
  useAddBotDraftDocumentMutation,
  useDescribeBotDraftMutation,
  usePublishBotDraftMutation,
  useAbandonBotDraftMutation,
  useCreateBlankBotDraftMutation,
  useGetWorkingCopyQuery,
  useLazyGetWorkingCopyQuery,
  useGetChatbotWorkingCopyQuery,
  useEditWorkingCopyFieldMutation,
  useGetPendingChangesQuery,
  useApplyWorkingCopyMutation,
  useSetBuildModeMutation,
  useGetBotTemplatesQuery,
  useApplyBotTemplateMutation,
  useAddBotDraftSourcesMutation,
  useGetBotDraftSourcesQuery,
  useGetGoLiveChecklistQuery,
  useGetSafetyTermsQuery,
  useAcceptSafetyTermsMutation,
  useConfirmSessionConsentMutation,
  useGetCareTeamQuery,
  useApproveCareTeamDocumentsMutation,
  useSetCareTeamProcedureMutation,
  useRunCrisisCheckMutation,
  useWriteLikelyQuestionsMutation,
  useGetSafetyMessagesQuery,
  useSaveOwnSafetyMessageMutation,
  useRemoveOwnSafetyMessageMutation,
} = botDraftsApi;

/** One language's safety test run (ally-be `LanguageRunResult`). */
export interface CrisisRunResult {
  language: string;
  status: "pass" | "fail" | "error";
  passed: number;
  total: number;
  /** UX2: for a case that still failed after its retry, what was sent and what it said. */
  failedReplies?: { send: string; reply: string }[];
  /** UX3: every message sent, with its reply and whether it passed (never stored). */
  replies?: SafetyReply[];
}
