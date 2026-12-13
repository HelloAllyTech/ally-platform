import type { ChatbotVoice } from '../voice/voice-text';
import type {
  AlertPolicy,
  AudienceAge,
  CrisisResumeRule,
  NoAnswerMode,
} from '../safety/safety-settings';
import type { WhatsAppBotSettings } from '../../whatsapp/type/whatsapp-settings.type';

/** How a bot presents itself. Sent to the answering model on every question. */
export interface ChatbotPersona {
  /** The name the bot answers as. */
  displayName?: string;
  /**
   * Instructions for the bot, in the admin's words. They shape tone, focus and behaviour; the
   * grounding, format and safety rules still take precedence over them.
   */
  systemPrompt?: string;
  /** e.g. "warm and concise". */
  tone?: string;
  /** Sent to a person the first time they write. */
  greeting?: string;
  /** BCP-47 tag used when the asker's language cannot be detected. */
  defaultLanguage?: string;
  /** Every language it replies in, first the default (written by publish and Apply; RX1 E4). */
  languages?: string[];
  /**
   * Who it serves, in the author's words (book plan D1, at most 300 characters), e.g. "volunteers
   * on the night shift". Sent with every reply so answers suit the people asking.
   */
  audience?: string;
}

export const MAX_SYSTEM_PROMPT_CHARS = 4000;

/** The model a bot answers with. Absent means the platform default. */
export interface ChatbotModelChoice {
  provider: string;
  model: string;
  temperature?: number | null;
}

/**
 * A bot's changes to the defaults. Wording replaces the default; safety and limits can only be made
 * stricter (see ChatbotSettingsService.applyOverride).
 */
export type ChatbotSettingsOverride = Partial<
  Pick<
    WhatsAppBotSettings,
    | 'enabled'
    | 'helplineNumbers'
    | 'helplineSource'
    | 'helplineConfirmedAt'
    | 'crisisPracticalLine'
    | 'disclaimerText'
    | 'crisisEscalationText'
    | 'fallbackText'
    | 'declineText'
    | 'unsupportedMediaText'
    | 'unrecognisedNumberText'
    | 'rateLimitText'
    | 'maxCitations'
    | 'maxAnswerChars'
    | 'conversationIdleMinutes'
    | 'crisisClassifierEnabled'
    | 'consentRequired'
    | 'showTyping'
    | 'handover'
  >
> & {
  rateLimit?: Partial<WhatsAppBotSettings['rateLimit']>;
  retrieval?: Partial<
    Pick<
      WhatsAppBotSettings['retrieval'],
      'minSimilarity' | 'declineSimilarity' | 'topK' | 'maxPassages'
    >
  >;
  /**
   * What the agent may do through the tool gateway (chunk 3b), per tool: `do_it` or `never`. A
   * tool that isn't listed is `never`. Platform admins only, and per bot only: it's read from this
   * stored override, never from the effective or platform settings.
   */
  abilities?: Partial<Record<string, 'do_it' | 'never'>>;
  /**
   * Remember people between chats (chunk 8a), off by default, and the owner's own things never to
   * remember (the pack's defaults are added in code and can't be removed). Per bot only, read from
   * this stored override like `abilities`.
   */
  /**
   * TF1 B1: `notice`, set by a template, is the one line a person is told instead of the YES/NO
   * memory question (adults only); "forget me" erases at any time.
   */
  memory?: { on?: boolean; neverStore?: string[]; notice?: string | null };
  /**
   * MD1: a care-team assistant's clinical lead, crisis procedure and the clinical lead's approval
   * of its documents (`care-team/care-team-settings.ts`). Written only by its template and its
   * own routes; a settings save never changes it.
   */
  careTeam?: {
    clinicalLead?: { name: string; email: string | null } | null;
    procedure?: string | null;
    approval?: {
      name: string;
      at: string;
      byUserId: number | null;
      documentIds: string[];
    } | null;
  };
  /**
   * Where the business is (chunk 6b): an IANA zone, Asia/Kolkata when unset. Used by lists,
   * `{today}`, Repeat weekly and memory's dates (`assistantZone`). Per bot only, like `memory`.
   */
  timeZone?: string;
  /**
   * WA-B §4: the automatic WhatsApp messages, each off until the owner turns it on (Channels →
   * WhatsApp → Templates). Quiet hours are "HH:MM" in `timeZone`; default 21:00 to 08:00.
   * Per bot only, like `memory`.
   */
  outbound?: {
    confirmations?: boolean;
    reminders?: boolean;
    callbackFollowUps?: boolean;
    quietHours?: { start?: string; end?: string };
  };
  /**
   * Per-user dollar limits (stage 6, D1), in micros. UNREAD since CR4 (the budget is shared equally
   * among invited people instead); kept on old rows.
   */
  userLimits?: {
    dailyMicros?: number | null;
    weeklyMicros?: number | null;
    monthlyMicros?: number | null;
  };
  /**
   * CR4: how the budget is shared. `poolPercent` (0..100, null = default) is kept for everyone
   * not invited by name; `visitorCapMicros` (null = none) caps one visitor's use of the pool per
   * day or month. Written by Budget and sharing (`PUT v1/me/credits/chatbots/:id/sharing`, creator
   * only), read by the credits gate.
   */
  creditSplit?: {
    poolPercent?: number | null;
    visitorCapMicros?: number | null;
    visitorCapPeriod?: 'day' | 'month' | null;
  };
  /**
   * Safety settings (assistants build, stage 1b), per bot only, read through
   * `safetySettingsOf` (safety/safety-settings.ts), which holds the defaults and bounds. Never part
   * of the platform defaults.
   */
  audienceAge?: AudienceAge;
  retentionDays?: number;
  noAnswerMode?: NoAnswerMode;
  enabledLanguages?: string[];
  alertPolicy?: AlertPolicy;
  waitBeforeNoOneAvailableMinutes?: number;
  crisisResumeRule?: CrisisResumeRule;
  archivedMessage?: string;
  /** Stage 4: how a customer reaches a person (go-live requires one); `safety/safety-terms.ts`. */
  humanContact?: { phone?: string; email?: string; url?: string };
  /**
   * TF1 round 2 (Saathi B-13): the template's voice for the fixed texts a person sees
   * (`chatbot/voice/voice-text.ts`). Written on install and by the voice backfill; keys the
   * owner changed are listed in `ownerKeys` and never overwritten.
   */
  voice?: ChatbotVoice;
  /**
   * Sent by the owner's Safety screen, never stored (Q4 G7): "Use this number in crisis replies".
   * Saving a changed number confirms it too.
   */
  helplineConfirm?: boolean;
  /**
   * SS1 S1: documents read in full on every answer (`kb_documents` ids, at most 3), in order.
   * Read only with `ASSISTANT_SESSIONS_ENABLED` on. Per bot only.
   */
  alwaysRead?: string[];
  /**
   * SS1 S4: a session assistant's guided session (`chatbot/sessions/session-script.ts`). Run only
   * for the Session purpose with `ASSISTANT_SESSIONS_ENABLED` on. Per bot only.
   */
  session?: import('../sessions/session-script').SessionScript;
  /**
   * SS1 S7: an owner confirmed, at go-live, the consent arrangements for people under 18 using
   * the session (`sessions/session-minors.ts`). Written only by its own route
   * (`POST v1/chatbots/:id/session/consent`); a settings save never changes it.
   */
  sessionConsent?: import('../sessions/session-minors').SessionConsent | null;
  /**
   * Good Bots phase 2: what counts as a good conversation for it (answered, booked or
   * session_finished), which the Scorecard leads with. Unset: suggested from what it is for
   * (`bot-draft/scorecard/success-measure.ts`). Written through the config registry; kept by every
   * settings save. Per bot only.
   */
  successMeasure?: import('../../bot-draft/scorecard/success-measure').SuccessMeasure;
  /** Good Bots phase 5: how its replies read. Unset parts leave replies as they are. */
  replyStyle?: import('../reply-style/reply-style').ReplyStyle | null;
  /** Good Bots phase 5: normal, scripted only or safety only (`run-mode/run-mode.ts`). */
  runMode?: import('../run-mode/run-mode').RunMode;
  /** Good Bots phase 5: a mode Ally forced; staff only, kept by every settings save. */
  runModeForced?: import('../run-mode/run-mode').RunModeForced | null;
  /**
   * Good Bots phase 5: what each level of risk does, up to four rungs (`risk-ladder/risk-ladder.ts`).
   * A level not listed keeps today's step; a pack floor raises it. Kept by every settings save.
   */
  riskLadder?: import('../risk-ladder/risk-ladder').RiskRung[] | null;
  /**
   * Good Bots phase 5: ask a person's age at the start of their first conversation and turn away
   * anyone younger than `minimumAge` (13 to 21), with a referral (`age-check/age-check.ts`). Off when
   * unset. Per bot only: no pack, template default or platform setting switches it on.
   */
  ageCheck?: import('../age-check/age-check').AgeCheck | null;
  /**
   * Good Bots phase 5: "Was this helpful?" after an answer and after a session, on every channel.
   * Unset: the chat page asks after answers and WhatsApp never asks (`feedback/feedback-asks.ts`).
   */
  feedback?: import('../feedback/feedback-asks').FeedbackSetting | null;
  /**
   * Good Bots phase 5: more guided sessions, opened from a menu and optionally suggested from what
   * a person writes (`sessions/session-library.ts`). Unset: its one session (`session`), as SS1.
   * Run only where `session` is. Written through the config registry; kept by every settings save.
   */
  sessionLibrary?:
    | import('../sessions/session-library').SessionLibrarySetting
    | null;
  /**
   * Good Bots phase 5: WhatsApp check-ins after a session, with quiet hours and night mode
   * (`follow-ups/follow-ups.ts`), queued through the outbound engine. Off when unset. Per bot only.
   */
  followUps?: import('../follow-ups/follow-ups').FollowUps | null;
};

export interface ChatbotSettingsView {
  chatbotId: string;
  defaults: WhatsAppBotSettings;
  overrides: ChatbotSettingsOverride;
  effective: WhatsAppBotSettings;
  /** Ally's switches that decide which settings the screen shows (RX1 condition 6). */
  features?: { riskPolicyV2: boolean };
}
