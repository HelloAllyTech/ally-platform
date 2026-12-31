import type { Storyboard } from "@ally-ui-mono/storypot-player";
import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Ally Storypot: the organisation's own routes (`/v1/storypot/...`) and Ally staff's
 * (`/v1/admin/storypot/...`). ally-be checks access on every request; nothing here decides it.
 */

export type StorypotRole = "owner" | "editor" | "approver" | "viewer";
export type StorypotAbility =
  | "manageTeam"
  | "manageAccounts"
  | "editIngredients"
  | "editVideos"
  | "approve"
  | "share"
  | "askForChanges"
  | "runChecks"
  | "watch";
export type StorypotIngredientKind = "theme" | "knowledge" | "data" | "image" | "script" | "rule";

export interface StorypotAccess {
  member: boolean;
  enabled: boolean;
  role: StorypotRole | null;
}

export interface StorypotMe {
  user: { name: string; email: string };
  organisation: { id: string; name: string };
  role: StorypotRole;
  can: Record<StorypotAbility, boolean>;
  setup: { ingredients: boolean; team: boolean; accounts: boolean };
  stopped: boolean;
  sample: { files: boolean; ai: boolean; voice: boolean };
}

export interface StorypotChangeLine {
  where: string;
  what: string;
  before: string | null;
  after: string | null;
}

export interface StorypotChatAnswer {
  mode: "sample" | "live";
  reply: string;
  /** What would change. Null when the agent named no change that can be made. */
  proposal: { baseVersion: number; storyboard: Storyboard; lines: StorypotChangeLine[] } | null;
}

export type StorypotTemplateId = "invitation" | "thank_you" | "explainer";
export type StorypotPlatform = "instagram" | "facebook" | "linkedin";

export interface StorypotAccount {
  id: string;
  platform: StorypotPlatform;
  name: string;
  accountKind: string;
  /** A made-up account for sample mode. It can post nowhere. */
  pretend: boolean;
  needsReconnect: boolean;
  expiresSoon: boolean;
  connectedAt: string;
}

export interface StorypotPlatformInfo {
  platform: StorypotPlatform;
  name: string;
  accountKind: string;
  /** False: Ally's app for this platform is not set up here. */
  canConnect: boolean;
  /** False: test mode. Posts to this platform go nowhere. */
  realPosting: boolean;
}

export interface StorypotAccounts {
  accounts: StorypotAccount[];
  platforms: StorypotPlatformInfo[];
}

export type StorypotPostStatus =
  | "waiting"
  | "posting"
  | "posted"
  | "failed"
  | "unknown"
  | "cancelled";

export interface StorypotSharePost {
  id: string;
  platform: StorypotPlatform;
  account: string;
  caption: string;
  status: StorypotPostStatus;
  test: boolean;
  link: string | null;
  error: string | null;
  postedAt: string | null;
}

export interface StorypotShare {
  id: string;
  version: number;
  status: "confirmed" | "cancelled";
  scheduledFor: string | null;
  confirmedBy: string | null;
  confirmedAt: string;
  cancelReason: string | null;
  posts: StorypotSharePost[];
}

export interface StorypotSharing extends StorypotAccounts {
  canShare: boolean;
  reason: string | null;
  shares: StorypotShare[];
}

export interface StorypotFailedJob {
  id: string;
  tenantId: string;
  videoId: string;
  version: number;
  attempts: number;
  error: string;
  creditsReturned: number;
  createdAt: string;
  finishedAt: string | null;
}

export interface StorypotFailedPost {
  id: string;
  tenantId: string;
  videoId: string;
  platform: StorypotPlatform;
  status: "failed" | "unknown";
  test: boolean;
  attempts: number;
  reason: string;
  technical: string;
  updatedAt: string;
}

export interface StorypotIngredient {
  id: string;
  kind: StorypotIngredientKind;
  title: string;
  text: string | null;
  source: string | null;
  content: Record<string, unknown> | null;
  hasFile: boolean;
  fileName: string | null;
  fileMime: string | null;
  status: "ready" | "held";
  holdReason: string | null;
  fromWebsite: boolean;
  createdAt: string;
}

export interface StorypotTheme {
  logoIngredientId?: string | null;
  colors?: { primary?: string; secondary?: string; accent?: string };
  style?: "paper" | "blocks";
  characterStyle?: string;
  voice?: string;
  music?: string;
  tone?: string;
}

export interface StorypotWebsiteRead {
  id: string;
  url: string;
  status: "reading" | "done" | "failed";
  found: {
    colors: string[];
    logoUrl: string | null;
    siteName: string | null;
    pages: { url: string; title: string }[];
    skipped: { url: string; reason: string }[];
  } | null;
  error: string | null;
  createdAt: string;
}

export interface StorypotIngredients {
  items: StorypotIngredient[];
  summary: Record<StorypotIngredientKind, { ready: number; held: number }>;
  theme: StorypotTheme;
  website: StorypotWebsiteRead | null;
}

export interface StorypotTeamMember {
  id: string;
  name: string;
  email: string;
  role: StorypotRole;
  status: "invited" | "active";
  isYou: boolean;
}

export interface StorypotCredits {
  balance: number;
  reserved: number;
  history: {
    id: string;
    kind: "grant" | "reserve" | "release" | "spend" | "ai_cost";
    amount: number;
    balanceAfter: number;
    note: string;
    videoId: string | null;
    createdAt: string;
  }[];
  prices: { finalVideo: number; extraLanguage: number };
}

export interface StorypotVideoRow {
  id: string;
  title: string;
  status: "draft" | "approved";
  startKind: "script" | "idea" | "template";
  language: "en" | "hi";
  style: "paper" | "blocks";
  currentVersion: number;
  updatedAt: string;
}

export interface StorypotSuggestion {
  id: string;
  sceneId: string;
  before: string;
  after: string;
  reason: string;
}

export interface StorypotVideoVersion {
  version: number;
  note: string;
  source: "start" | "form" | "suggestion" | "chat" | "undo" | "restore";
  by: string | null;
  createdAt: string;
}

export interface StorypotVideo extends StorypotVideoRow {
  /** Their own script, exactly as they gave it. */
  originalScript: string | null;
  aiMode: "sample" | "live";
  approvedVersion: number | null;
  storyboard: Storyboard;
  seconds: number;
  problems: { sceneId: string | null; problem: string; detail: string }[];
  canUndo: boolean;
  suggestions: StorypotSuggestion[];
  versions: StorypotVideoVersion[];
  /** The spoken voice. `sample`: a silent track stands in for it. */
  voice: {
    mode: "sample" | "live";
    ready: boolean;
    missingScenes: number;
    clips: { sceneId: string; clipId: string; durationMs: number }[];
  };
  /** Credits one final video takes. */
  finalCost: number;
  /** The newest final video asked for. `isCurrent`: it shows the version on screen. */
  final: StorypotFinalVideo | null;
  /** The newest final video that was made and can be downloaded. */
  lastMade: { version: number; isCurrent: boolean; sampleVoice: boolean } | null;
}

export interface StorypotCheck {
  id: "script" | "facts" | "read" | "private" | "safety";
  title: string;
  passed: boolean;
  detail: string;
  scenes?: number[];
}

export interface StorypotClaim {
  id: string;
  text: string;
  /** `supported`: an ingredient backs it. `confirmed`: a person said it is true. */
  status: "waiting" | "supported" | "confirmed";
  supportedBy: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
}

export interface StorypotChecks {
  version: number;
  status: "draft" | "approved";
  mode: "sample" | "live";
  /** False until the fact and safety check has run on this version. */
  checked: boolean;
  checks: StorypotCheck[];
  claims: StorypotClaim[];
  canApprove: boolean;
  changesAsked: { note: string; version: number; by: string | null; at: string } | null;
}

export interface StorypotFinalVideo {
  id: string;
  status: "waiting" | "working" | "done" | "failed";
  progress: number;
  version: number;
  isCurrent: boolean;
  sampleVoice: boolean;
  seconds: number | null;
  finishedAt: string | null;
}

export type StorypotOrgState = "on" | "waiting" | "off";

export interface StorypotAdminOrgRow {
  id: string;
  name: string;
  state: StorypotOrgState;
  ownerInvited: boolean;
  videosThisMonth: number;
}

export interface StorypotAdminOrg {
  id: string;
  name: string;
  enabled: boolean;
  strictChecks: boolean;
  hasCredits: boolean;
  credits: { balance: number; reserved: number };
  defaultStartingCredits: number;
  owners: { id: string; email: string; name: string; status: "invited" | "active" }[];
  teamSize: number;
}

export interface StorypotAdminSettings {
  prices: {
    startingCredits: number;
    finalVideo: number;
    extraLanguage: number;
    creditsPerAiCent: number;
  };
  switches: {
    stopAll: boolean;
    rendering: boolean;
    websiteReading: boolean;
    realPosting: { instagram: boolean; facebook: boolean; linkedin: boolean };
  };
  safety_rules: {
    blockedPhrases: string[];
    strictTopics: { health: boolean; mentalHealth: boolean; children: boolean };
  };
  styles: { id: string; name: string; enabled: boolean }[];
  templates: { id: string; name: string; enabled: boolean }[];
  models: { writer: string; helper: string };
}

export interface StorypotAccessLogRow {
  id: string;
  organisation: string;
  staff: string;
  reason: string;
  opened: string;
  createdAt: string;
}

export const storypotApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getStorypotAccess: builder.query<StorypotAccess, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ACCESS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotMe: builder.query<StorypotMe, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ME, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),

    getStorypotIngredients: builder.query<StorypotIngredients, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.INGREDIENTS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    saveStorypotTheme: builder.mutation<StorypotIngredient, StorypotTheme>({
      query: body => ({ url: ApiEndpoints.STORYPOT.THEME, method: HttpMethod.PUT, body }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    createStorypotIngredient: builder.mutation<
      StorypotIngredient,
      { kind: StorypotIngredientKind; title?: string; text: string; source?: string }
    >({
      query: body => ({ url: ApiEndpoints.STORYPOT.INGREDIENTS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    uploadStorypotIngredient: builder.mutation<
      StorypotIngredient,
      { kind: StorypotIngredientKind; file: File; title?: string; source?: string }
    >({
      query: ({ kind, file, title, source }) => {
        const body = new FormData();
        body.append("kind", kind);
        if (title) body.append("title", title);
        if (source) body.append("source", source);
        body.append("file", file);
        return { url: ApiEndpoints.STORYPOT.INGREDIENT_UPLOAD, method: HttpMethod.POST, body };
      },
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    updateStorypotIngredient: builder.mutation<
      StorypotIngredient,
      { id: string; title?: string; text?: string; source?: string }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.STORYPOT.INGREDIENT(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    releaseStorypotIngredient: builder.mutation<StorypotIngredient, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.INGREDIENT_RELEASE(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    deleteStorypotIngredient: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.INGREDIENT(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    /** A picture's bytes, fetched with the sign-in token and handed back as a page-local address. */
    getStorypotFileUrl: builder.query<string, string>({
      query: id => ({
        url: ApiEndpoints.STORYPOT.INGREDIENT_FILE(id),
        method: HttpMethod.GET,
        responseHandler: async response =>
          response.ok ? URL.createObjectURL(await response.blob()) : response.json(),
      }),
    }),

    getStorypotVideos: builder.query<StorypotVideoRow[], void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.VIDEOS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotVideo: builder.query<StorypotVideo, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    readStorypotScriptFile: builder.mutation<{ text: string }, File>({
      query: file => {
        const body = new FormData();
        body.append("file", file);
        return { url: ApiEndpoints.STORYPOT.VIDEO_SCRIPT_FILE, method: HttpMethod.POST, body };
      },
    }),
    startStorypotVideo: builder.mutation<
      StorypotVideo,
      { startKind: "script"; script: string; title?: string; language: "en" | "hi" }
    >({
      query: body => ({ url: ApiEndpoints.STORYPOT.VIDEOS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotStartOptions: builder.query<
      { templates: { id: StorypotTemplateId; name: string }[] },
      void
    >({
      query: () => ({ url: ApiEndpoints.STORYPOT.VIDEO_START_OPTIONS, method: HttpMethod.GET }),
    }),
    /** Ways B and C. Answers with questions when something is missing, else the new video. */
    writeStorypotVideo: builder.mutation<
      { questions?: string[]; video?: StorypotVideo },
      {
        startKind: "idea" | "template";
        template?: StorypotTemplateId;
        brief?: string;
        answers?: { question: string; answer: string }[];
        language: "en" | "hi";
      }
    >({
      query: body => ({ url: ApiEndpoints.STORYPOT.VIDEO_WRITE, method: HttpMethod.POST, body }),
      invalidatesTags: (result: { video?: unknown } | undefined) =>
        result?.video ? [TAG_TYPES.STORYPOT] : [],
    }),
    /** Asks the agent for a change. It only proposes: this saves nothing. */
    chatStorypotVideo: builder.mutation<
      StorypotChatAnswer,
      { id: string; message: string; baseVersion: number }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_CHAT(id),
        method: HttpMethod.POST,
        body,
      }),
    }),
    saveStorypotStoryboard: builder.mutation<
      StorypotVideo,
      { id: string; storyboard: Storyboard; baseVersion: number; note?: string; via?: "chat" }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_STORYBOARD(id),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    undoStorypotVideo: builder.mutation<StorypotVideo, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO_UNDO(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotChecks: builder.query<StorypotChecks, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO_CHECKS(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    runStorypotChecks: builder.mutation<StorypotChecks, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO_CHECKS(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    confirmStorypotClaim: builder.mutation<StorypotChecks, { id: string; claimId: string }>({
      query: ({ id, claimId }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_CLAIM_CONFIRM(id, claimId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    askStorypotChanges: builder.mutation<StorypotChecks, { id: string; note: string }>({
      query: ({ id, note }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_ASK_CHANGES(id),
        method: HttpMethod.POST,
        body: { note },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    approveStorypotVideo: builder.mutation<
      { video: StorypotVideo; finalError: string | null },
      { id: string; baseVersion: number }
    >({
      query: ({ id, baseVersion }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_APPROVE(id),
        method: HttpMethod.POST,
        body: { baseVersion },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    addStorypotVoice: builder.mutation<StorypotVideo, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO_VOICE(id), method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    makeStorypotFinalVideo: builder.mutation<StorypotVideo, { id: string; baseVersion: number }>({
      query: ({ id, baseVersion }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_FINAL(id),
        method: HttpMethod.POST,
        body: { baseVersion },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    /** One scene's voice, fetched with the sign-in token and handed back as a page-local address. */
    getStorypotVoiceUrl: builder.query<string, { videoId: string; clipId: string }>({
      query: ({ videoId, clipId }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_VOICE_FILE(videoId, clipId),
        method: HttpMethod.GET,
        responseHandler: async response =>
          response.ok ? URL.createObjectURL(await response.blob()) : response.json(),
      }),
    }),
    /** The finished MP4, the same way. Never kept: each download asks again. */
    getStorypotFinalVideoUrl: builder.query<string, string>({
      query: id => ({
        url: ApiEndpoints.STORYPOT.VIDEO_FINAL_FILE(id),
        method: HttpMethod.GET,
        responseHandler: async response =>
          response.ok ? URL.createObjectURL(await response.blob()) : response.json(),
      }),
      keepUnusedDataFor: 0,
    }),
    restoreStorypotVideo: builder.mutation<StorypotVideo, { id: string; version: number }>({
      query: ({ id, version }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_RESTORE(id, version),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    answerStorypotSuggestion: builder.mutation<
      StorypotVideo,
      { id: string; suggestionId: string; answer: "accept" | "decline" }
    >({
      query: ({ id, suggestionId, answer }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_SUGGESTION(id, suggestionId, answer),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),

    readStorypotWebsite: builder.mutation<StorypotWebsiteRead, { url: string }>({
      query: body => ({ url: ApiEndpoints.STORYPOT.WEBSITE_READ, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotWebsiteRead: builder.query<StorypotWebsiteRead, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.WEBSITE_READ_ONE(id), method: HttpMethod.GET }),
    }),

    getStorypotTeam: builder.query<StorypotTeamMember[], void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.TEAM, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    inviteStorypotMember: builder.mutation<
      { id: string; emailSent: boolean },
      { email: string; role: StorypotRole }
    >({
      query: body => ({ url: ApiEndpoints.STORYPOT.TEAM_INVITE, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    resendStorypotInvite: builder.mutation<{ emailSent: boolean }, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.TEAM_RESEND(id), method: HttpMethod.POST }),
    }),
    changeStorypotRole: builder.mutation<StorypotTeamMember[], { id: string; role: StorypotRole }>({
      query: ({ id, role }) => ({
        url: ApiEndpoints.STORYPOT.TEAM_MEMBER(id),
        method: HttpMethod.PATCH,
        body: { role },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    removeStorypotMember: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.TEAM_MEMBER(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),

    getStorypotCredits: builder.query<StorypotCredits, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.CREDITS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),

    // ---- Ally staff ----

    getStorypotAdminOrgs: builder.query<StorypotAdminOrgRow[], string | void>({
      query: search => ({
        url: ApiEndpoints.STORYPOT.ADMIN_ORGANISATIONS,
        method: HttpMethod.GET,
        params: search ? { search } : undefined,
      }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotAdminOrg: builder.query<StorypotAdminOrg, string>({
      query: tenantId => ({
        url: ApiEndpoints.STORYPOT.ADMIN_ORGANISATION(tenantId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    saveStorypotAdminOrg: builder.mutation<
      {
        organisation: StorypotAdminOrg;
        invitation: { email: string; emailSent: boolean } | null;
      },
      {
        tenantId: string;
        enabled: boolean;
        strictChecks?: boolean;
        startingCredits?: number;
        ownerEmail?: string;
      }
    >({
      query: ({ tenantId, ...body }) => ({
        url: ApiEndpoints.STORYPOT.ADMIN_ORGANISATION(tenantId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    resendStorypotOwnerInvite: builder.mutation<
      { emailSent: boolean },
      { tenantId: string; memberId: string }
    >({
      query: ({ tenantId, memberId }) => ({
        url: ApiEndpoints.STORYPOT.ADMIN_RESEND_OWNER(tenantId, memberId),
        method: HttpMethod.POST,
      }),
    }),
    grantStorypotCredits: builder.mutation<
      unknown,
      { tenantId: string; amount: number; note: string }
    >({
      query: ({ tenantId, ...body }) => ({
        url: ApiEndpoints.STORYPOT.ADMIN_ORGANISATION_CREDITS(tenantId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    openStorypotContent: builder.mutation<
      { id: string; expiresAt: string },
      { tenantId: string; reason: string; opened: string }
    >({
      query: ({ tenantId, ...body }) => ({
        url: ApiEndpoints.STORYPOT.ADMIN_OPEN_CONTENT(tenantId),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotAdminCredits: builder.query<
      { id: string; name: string; balance: number; reserved: number }[],
      void
    >({
      query: () => ({ url: ApiEndpoints.STORYPOT.ADMIN_CREDITS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotAccessLog: builder.query<StorypotAccessLogRow[], void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ADMIN_ACCESS_LOG, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotAccounts: builder.query<StorypotAccounts, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ACCOUNTS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    /** The platform's own sign-in address. The browser is sent there; no password passes through Ally. */
    startStorypotConnect: builder.mutation<{ url: string }, StorypotPlatform>({
      query: platform => ({
        url: ApiEndpoints.STORYPOT.ACCOUNT_CONNECT,
        method: HttpMethod.POST,
        body: { platform },
      }),
    }),
    completeStorypotConnect: builder.mutation<
      StorypotAccounts,
      { platform: StorypotPlatform; code: string; state: string }
    >({
      query: body => ({
        url: ApiEndpoints.STORYPOT.ACCOUNT_COMPLETE,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    addStorypotPretendAccount: builder.mutation<
      StorypotAccounts,
      { platform: StorypotPlatform; failsOnce?: boolean }
    >({
      query: body => ({
        url: ApiEndpoints.STORYPOT.ACCOUNT_PRETEND,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    removeStorypotAccount: builder.mutation<StorypotAccounts, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.ACCOUNT(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotShares: builder.query<StorypotSharing, string>({
      query: id => ({ url: ApiEndpoints.STORYPOT.VIDEO_SHARES(id), method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT],
    }),
    suggestStorypotCaptions: builder.mutation<
      { mode: "sample" | "live"; captions: Partial<Record<StorypotPlatform, string>> },
      { id: string; platforms: StorypotPlatform[] }
    >({
      query: ({ id, platforms }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_SHARE_CAPTIONS(id),
        method: HttpMethod.POST,
        body: { platforms },
      }),
    }),
    confirmStorypotShare: builder.mutation<
      StorypotSharing,
      {
        id: string;
        baseVersion: number;
        posts: { accountId: string; caption: string }[];
        scheduledFor?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.STORYPOT.VIDEO_SHARES(id),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    cancelStorypotShare: builder.mutation<StorypotSharing, string>({
      query: shareId => ({
        url: ApiEndpoints.STORYPOT.SHARE_CANCEL(shareId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    retryStorypotPost: builder.mutation<StorypotSharing, string>({
      query: postId => ({
        url: ApiEndpoints.STORYPOT.SHARE_POST_RETRY(postId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    resolveStorypotPost: builder.mutation<StorypotSharing, { postId: string; wasPosted: boolean }>({
      query: ({ postId, wasPosted }) => ({
        url: ApiEndpoints.STORYPOT.SHARE_POST_RESOLVE(postId),
        method: HttpMethod.POST,
        body: { wasPosted },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT],
    }),
    getStorypotFailedPosts: builder.query<StorypotFailedPost[], void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ADMIN_FAILED_POSTS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotFailedJobs: builder.query<StorypotFailedJob[], void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ADMIN_FAILED_JOBS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    getStorypotAdminSettings: builder.query<StorypotAdminSettings, void>({
      query: () => ({ url: ApiEndpoints.STORYPOT.ADMIN_SETTINGS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
    saveStorypotAdminSetting: builder.mutation<
      unknown,
      { key: keyof StorypotAdminSettings; value: unknown }
    >({
      query: ({ key, value }) => ({
        url: ApiEndpoints.STORYPOT.ADMIN_SETTING(key),
        method: HttpMethod.PUT,
        body: { value },
      }),
      invalidatesTags: [TAG_TYPES.STORYPOT_ADMIN],
    }),
  }),
});

export const {
  useGetStorypotAccessQuery,
  useGetStorypotMeQuery,
  useGetStorypotIngredientsQuery,
  useSaveStorypotThemeMutation,
  useCreateStorypotIngredientMutation,
  useUploadStorypotIngredientMutation,
  useUpdateStorypotIngredientMutation,
  useReleaseStorypotIngredientMutation,
  useDeleteStorypotIngredientMutation,
  useGetStorypotFileUrlQuery,
  useReadStorypotWebsiteMutation,
  useGetStorypotVideosQuery,
  useGetStorypotVideoQuery,
  useReadStorypotScriptFileMutation,
  useStartStorypotVideoMutation,
  useWriteStorypotVideoMutation,
  useChatStorypotVideoMutation,
  useGetStorypotStartOptionsQuery,
  useSaveStorypotStoryboardMutation,
  useUndoStorypotVideoMutation,
  useRestoreStorypotVideoMutation,
  useAddStorypotVoiceMutation,
  useGetStorypotChecksQuery,
  useRunStorypotChecksMutation,
  useConfirmStorypotClaimMutation,
  useAskStorypotChangesMutation,
  useApproveStorypotVideoMutation,
  useMakeStorypotFinalVideoMutation,
  useAnswerStorypotSuggestionMutation,
  useGetStorypotWebsiteReadQuery,
  useGetStorypotTeamQuery,
  useInviteStorypotMemberMutation,
  useResendStorypotInviteMutation,
  useChangeStorypotRoleMutation,
  useRemoveStorypotMemberMutation,
  useGetStorypotCreditsQuery,
  useGetStorypotAdminOrgsQuery,
  useGetStorypotAdminOrgQuery,
  useSaveStorypotAdminOrgMutation,
  useResendStorypotOwnerInviteMutation,
  useGrantStorypotCreditsMutation,
  useOpenStorypotContentMutation,
  useGetStorypotAdminCreditsQuery,
  useGetStorypotAccessLogQuery,
  useGetStorypotFailedJobsQuery,
  useGetStorypotFailedPostsQuery,
  useGetStorypotAccountsQuery,
  useStartStorypotConnectMutation,
  useCompleteStorypotConnectMutation,
  useAddStorypotPretendAccountMutation,
  useRemoveStorypotAccountMutation,
  useGetStorypotSharesQuery,
  useSuggestStorypotCaptionsMutation,
  useConfirmStorypotShareMutation,
  useCancelStorypotShareMutation,
  useRetryStorypotPostMutation,
  useResolveStorypotPostMutation,
  useGetStorypotAdminSettingsQuery,
  useSaveStorypotAdminSettingMutation,
} = storypotApi;
