/**
 * Ally Storypot: fixed names and limits. Nothing here depends on any other product.
 * Prices are placeholders (docs/storypot/CONTEXT.md) and can be changed by Ally staff in
 * `storypot_settings`; the values below are only what a fresh install starts with.
 */

/** A person's role on one organisation's Storypot team. */
export const STORYPOT_ROLES = [
  'owner',
  'editor',
  'approver',
  'viewer',
] as const;
export type StorypotRole = (typeof STORYPOT_ROLES)[number];

export const STORYPOT_MEMBER_STATUSES = [
  'invited',
  'active',
  'removed',
] as const;
export type StorypotMemberStatus = (typeof STORYPOT_MEMBER_STATUSES)[number];

export const STORYPOT_INGREDIENT_KINDS = [
  'theme',
  'knowledge',
  'data',
  'image',
  'script',
  'rule',
] as const;
export type StorypotIngredientKind = (typeof STORYPOT_INGREDIENT_KINDS)[number];

/** `held`: the file or text seems to contain private details and is not used until an Owner decides. */
export const STORYPOT_INGREDIENT_STATUSES = ['ready', 'held'] as const;
export type StorypotIngredientStatus =
  (typeof STORYPOT_INGREDIENT_STATUSES)[number];

export const STORYPOT_LEDGER_KINDS = [
  'grant',
  'reserve',
  'release',
  'spend',
  'ai_cost',
] as const;
export type StorypotLedgerKind = (typeof STORYPOT_LEDGER_KINDS)[number];

export const STORYPOT_WEBSITE_READ_STATUSES = [
  'reading',
  'done',
  'failed',
] as const;
export type StorypotWebsiteReadStatus =
  (typeof STORYPOT_WEBSITE_READ_STATUSES)[number];

export const STORYPOT_LIMITS = {
  /** Uploads (rule 12). */
  imageBytes: 8 * 1024 * 1024,
  documentBytes: 15 * 1024 * 1024,
  /** Typed text kept on one ingredient. */
  textChars: 20000,
  titleChars: 120,
  /** Website reading (rule 11). */
  websitePages: 12,
  websitePageBytes: 1024 * 1024,
  websiteRedirects: 5,
  websiteTimeoutMs: 10000,
  websiteTextCharsPerPage: 6000,
  /** A reason staff give before opening an organisation's scripts or videos. */
  reasonMinChars: 10,
  reasonMaxChars: 500,
  teamSize: 50,
} as const;

/** Keys in the platform-wide `storypot_settings` table. */
export const STORYPOT_SETTING_KEYS = [
  'prices',
  'switches',
  'safety_rules',
  'styles',
  'templates',
  'models',
] as const;
export type StorypotSettingKey = (typeof STORYPOT_SETTING_KEYS)[number];

export interface StorypotPrices {
  /** Credits a new organisation starts with unless staff type another number. */
  startingCredits: number;
  /** Credits for one final video. */
  finalVideo: number;
  /** Credits for each extra language of the same video. */
  extraLanguage: number;
  /** Credits taken per US cent of AI cost (script, checks, captions, voice). */
  creditsPerAiCent: number;
}

export interface StorypotSwitches {
  /** Stops every render and every share at once. Reading and editing still work. */
  stopAll: boolean;
  rendering: boolean;
  websiteReading: boolean;
  /** Real posting per platform. Off means test mode: nothing leaves Ally. */
  realPosting: { instagram: boolean; facebook: boolean; linkedin: boolean };
}

export interface StorypotSafetyRules {
  /** Words or phrases no script may contain, for every organisation. */
  blockedPhrases: string[];
  /** Stricter checks for health, mental health and children; a failed check blocks approval. */
  strictTopics: { health: boolean; mentalHealth: boolean; children: boolean };
}

export interface StorypotStyleSwitch {
  id: 'paper' | 'blocks';
  name: string;
  enabled: boolean;
}

export interface StorypotTemplateSwitch {
  id: 'invitation' | 'thank_you' | 'explainer';
  name: string;
  enabled: boolean;
}

export interface StorypotModels {
  /** Scripts, storyboards, chat changes, fact and safety checks. */
  writer: string;
  /** Captions, sorting ingredients and other small jobs. */
  helper: string;
}

export interface StorypotSettingValues {
  prices: StorypotPrices;
  switches: StorypotSwitches;
  safety_rules: StorypotSafetyRules;
  styles: StorypotStyleSwitch[];
  templates: StorypotTemplateSwitch[];
  models: StorypotModels;
}

/** Placeholder starting values. Real prices are a decision for Ally, not for this file. */
export const STORYPOT_DEFAULT_SETTINGS: StorypotSettingValues = {
  prices: {
    startingCredits: 500,
    finalVideo: 40,
    extraLanguage: 20,
    creditsPerAiCent: 1,
  },
  switches: {
    stopAll: false,
    rendering: true,
    websiteReading: true,
    realPosting: { instagram: false, facebook: false, linkedin: false },
  },
  safety_rules: {
    blockedPhrases: [],
    strictTopics: { health: true, mentalHealth: true, children: true },
  },
  styles: [
    { id: 'paper', name: 'Soft paper shapes', enabled: true },
    { id: 'blocks', name: 'Bold geometric blocks', enabled: true },
  ],
  templates: [
    { id: 'invitation', name: 'Invitation', enabled: true },
    { id: 'thank_you', name: 'Thank you', enabled: true },
    { id: 'explainer', name: 'Explainer', enabled: true },
  ],
  models: { writer: 'claude-sonnet-5-5', helper: 'claude-haiku-5-5' },
};

/** What each team role may do. The single place the role rules are written down. */
export const STORYPOT_CAN = {
  manageTeam: ['owner'],
  manageAccounts: ['owner'],
  editIngredients: ['owner', 'editor'],
  editVideos: ['owner', 'editor'],
  approve: ['owner', 'approver'],
  share: ['owner', 'approver'],
  askForChanges: ['owner', 'approver'],
  /** Runs the fact and safety check, which can cost credits. */
  runChecks: ['owner', 'editor', 'approver'],
  watch: ['owner', 'editor', 'approver', 'viewer'],
} as const satisfies Record<string, readonly StorypotRole[]>;
export type StorypotAbility = keyof typeof STORYPOT_CAN;

export const STORYPOT_START_KINDS = ['script', 'idea', 'template'] as const;
export type StorypotStartKind = (typeof STORYPOT_START_KINDS)[number];
export type StorypotVideoStatus = 'draft' | 'approved';
export type StorypotVersionSource =
  | 'start'
  | 'form'
  | 'suggestion'
  | 'chat'
  | 'undo'
  | 'restore'
  | 'voice';
export type StorypotSuggestionStatus =
  | 'waiting'
  | 'accepted'
  | 'declined'
  | 'outdated';
/** `sample`: answers made by code, no model called. `live`: Claude, through Ally's AI layer. */
export type StorypotAiMode = 'sample' | 'live';

/** Limits on what someone can start a video from. */
export const STORYPOT_SCRIPT_LIMITS = {
  /** A script longer than this is far past a 40 second video; it is refused with a plain reason. */
  scriptChars: 3000,
  ideaChars: 300,
  videosPerOrganisation: 500,
} as const;

/**
 * What one AI call costs an organisation in credits, worked out from the size of what was sent
 * and what came back. PLACEHOLDERS, like every price here: US cents per 1,000 characters.
 * (Ally's own usage log records the real tokens; this is only what Storypot charges.)
 */
export const STORYPOT_AI_CENTS_PER_1000_CHARS = {
  writer: { prompt: 0.1, answer: 0.5 },
  helper: { prompt: 0.03, answer: 0.15 },
} as const;

export const STORYPOT_ERROR = {
  notOnTeam: 'STORYPOT_NOT_ON_TEAM',
  notEnabled: 'STORYPOT_NOT_ENABLED',
  roleCannot: 'STORYPOT_ROLE_CANNOT',
  stopped: 'STORYPOT_STOPPED',
  /** Someone else saved first; the page must load the newer version before saving again. */
  versionMoved: 'STORYPOT_VERSION_MOVED',
  /** Claude could not answer after one retry. The person's work is kept. */
  aiFailed: 'STORYPOT_AI_FAILED',
  voiceFailed: 'STORYPOT_VOICE_FAILED',
  /** A check failed or a claim is unanswered: the video cannot be approved yet. */
  checksFailed: 'STORYPOT_CHECKS_FAILED',
  notApproved: 'STORYPOT_NOT_APPROVED',
  cannotConnect: 'STORYPOT_CANNOT_CONNECT',
  notEnoughCredits: 'STORYPOT_NOT_ENOUGH_CREDITS',
} as const;
