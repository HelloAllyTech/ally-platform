import {
  MediaDeliveryService,
  PAGE_MEDIA,
  type PublicMedia,
} from '../media/media-delivery.service';
import { lookOf } from './page-look-value';
import type { WelcomeMedia } from './welcome-media';
import type { PublicImage } from '../bot-image/urls';
import {
  ON_DARK,
  PRESET_DEFAULTS,
  textOnColour,
  type PageFont,
  type PagePreset,
  type PageTheme,
} from '../type/page-look';
import { packHasCheck } from '../../bot-draft/safety-pack/pack-rules';
import { LedgerService } from 'src/billing/service/ledger.service';
import { careTeamCheck } from '../care-team/care-team';
import { maskPersonalData } from '../../knowledge-base/privacy/pii-scan';
import { WaSignInService } from './wa-sign-in.service';
import { usageContext } from 'src/billing/context/usage-context';
import { withFirstMessageParts } from '../engine/first-reply';
import { startNotice } from '../safety/chat-notice';
import { offMessage } from '../safety/off-message';
import { withoutStopLine } from '../safety/chat-notice';
export { withoutStopLine } from '../safety/chat-notice';
import { ActionsService } from '../actions/actions.service';
import { languageChoiceOf } from '../languages/language-choice';
import { CONSENT_BUTTONS } from '../privacy/memory-consent-copy';
import {
  enabledLanguagesOf,
  type LanguageChatbot,
} from '../languages/reply-language-for';
import {
  ActionPartsService,
  type ReplyParts,
} from '../actions/action-parts.service';
import { isIndiaAssistant } from '../agent-tools/list-tools';
import { StartCardsService, type PageStartCards } from './start-cards.service';
import {
  buttonLanguageOf,
  languageSource,
  messageLanguageOf,
  replyLanguageOf,
} from '../engine/reply-language';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac } from 'crypto';
import type { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AppConfigService } from '../../config/config.service';
import { ErrorCode } from '../../exception/error-code.enum';
import { LoggerService } from '../../logger/logger.service';
import { WaUnansweredQuestion } from '../../whatsapp/entity/wa-unanswered-question.entity';
import { INTERNAL_TITLES } from '../../whatsapp/util/reply-composer';
import {
  WaHandledBy,
  WaMessageDirection,
  WaMessageStatus,
} from '../../whatsapp/enum/whatsapp.enum';
import {
  BotPageEmbedDto,
  BotPageFeedbackDto,
  BotPageIntakeDto,
  BotPageSessionDto,
  BotPageVerifyDto,
} from '../dto/bot-page.dto';
import { isFailedRun } from '../engine/agent-runtime';
import { supportNumbers } from '../engine/support-numbers';
import { ChatbotEngineService } from '../engine/chatbot-engine.service';
import type {
  ChatbotDecision,
  ChatChannel,
  GateVerdict,
  LiveReply,
} from '../engine/chatbot-engine.types';
import { ChatbotContact } from '../entity/chatbot-contact.entity';
import { ChatbotConversation } from '../entity/chatbot-conversation.entity';
import { BotPageAccess } from '../enum/bot-page.enum';
import { AgentRuntimeUsed, ChatbotAccessMode } from '../enum/chatbot.enum';
import {
  ConversationChannel,
  ConversationMessageRole,
} from '../enum/conversation.enum';
import { ConversationService } from '../service/conversation.service';
import {
  AGENT_FALLBACK_EVENT,
  AgentFallbackEvent,
} from '../type/agent-runtime.event';
import {
  BOT_PAGE_BOUNDS,
  DEFAULT_BOT_PAGE_LIMITS,
  PrechatField,
} from '../type/bot-page.type';
import {
  BotPageAccessService,
  BotPageEligibility,
} from './bot-page-access.service';
import {
  IntakeError,
  intakeName,
  intakeRequired,
  StoredIntake,
  validateIntake,
} from './bot-page-intake';
import { BotPageOtpService } from './bot-page-otp.service';
import {
  BOT_PAGE_IP_LIMITS,
  BotPageRateLimitService,
} from './bot-page-rate-limit.service';
import { AvailableBotPage, BotPageService } from './bot-page.service';
import {
  BotPageVisitor,
  BotPageVisitorService,
  IssuedVisitor,
} from './bot-page-visitor.service';
import { cleanPageUrl } from './widget-host';
import { WidgetSitesService, widgetSiteHost } from './widget-sites.service';
import { SseWriter } from '../../common/sse/sse-writer';
import {
  handoverContactOf,
  handoverMessage,
  handoverOf,
} from '../handover/handover';
import { HandoverService } from '../handover/handover.service';
import { InboxEventsService } from '../inbox/inbox-events.service';
import { MemoryService } from '../memory/memory.service';
import { SummaryService } from '../memory/summary.service';
import { LeadAlertService } from './lead-alert.service';
import { TurnstileService } from './turnstile.service';
import { ListToolsService } from '../agent-tools/list-tools.service';
import {
  confirmedWrite,
  doneSteps,
  type PublicConfirmation,
  type PublicStep,
} from './live-steps';
import { FEEDBACK_OF_MESSAGES, FEEDBACK_UPSERT } from './answer-feedback.sql';
import {
  asksFeedback,
  canBeRated,
  sessionEndedIn,
} from '../feedback/feedback-asks';
import { ChatPrivacyService } from '../privacy/chat-privacy.service';
import { AnswerConflictService } from '../knowledge/answer-conflict.service';
import { CRISIS_LINK } from '../safety/crisis-copy';
import { packFor } from '../../bot-draft/safety-pack/safety-packs';

/** What a visitor's browser learns about a page. Nothing internal: no prompts, ids or settings. */
export interface PublicBotPage {
  /** The legacy link's key, for older clients. */
  slug: string;
  /** The page's address (`/chat/<publicId>`, stage 7): a page opened by its old link goes here. */
  publicId: string;
  access: BotPageAccess;
  /** Stage 7: the look is the name, the logo, one accent colour and a short welcome line. */
  branding: PublicBranding;
  suggestedQuestions: string[];
  /**
   * BT1 ("Reach more communities"): the language choice at the start, as quick replies, when the
   * assistant speaks English and Hindi. Each tap sends its fixed request in that language.
   */
  languageChoice?: { label: string; text: string }[];
  prechat: PrechatField[];
  maxMessageChars: number;
  language: AvailableBotPage['settings']['language'];
  /** Set when the page needs a Turnstile token to start a session. */
  turnstileSiteKey: string | null;
  /**
   * The chatbot's crisis information (R6), shown on the sign-in screen to every visitor before
   * any code is asked for, and under a blocked reply: the builder's own numbers first when set,
   * then the helpline link.
   */
  crisis: { numbers: string | null; helplineUrl: string; compact: boolean };
  /**
   * The fixed notice that an AI and people at the organisation may read the chat (stage 4), shown
   * on the page's first screen on every channel. Never empty: the owner's wording only when it
   * keeps that meaning.
   */
  notice: string;
  /**
   * The safety pack's required disclaimer (a health pack's "not a crisis service or medical
   * advice"), or the owner's longer wording that still contains it. Null when the bot's pack needs
   * none, or when `notice` already carries it. The free-text disclaimer is otherwise retired
   * (stage 7), but a pack's can't be removed.
   */
  disclaimer: string | null;
  /**
   * WA-C §4: "Continue with WhatsApp" (invite-only pages that list phones), and "Chat on WhatsApp
   * instead" (a wa.me link to the assistant's own number, no sign-in). Absent when neither applies.
   */
  whatsapp?: { signIn: boolean; chatLink: string | null };
}

/** CP1: the dark bubble. */
const BUBBLE_INK = '#17171C';

/** CP1: the public look of a page, from its settings and resolved images. */
function lookFor(
  settings: AvailableBotPage['settings'],
  paint: string,
  images: AvailableBotPage['brandImages'] | undefined,
): PublicLook {
  const look = lookOf(settings);
  const media = images?.welcomeMedia ?? null;
  return {
    accent: paint,
    onAccent: textOnColour(paint) ?? ON_DARK,
    logo: images?.logo ?? null,
    preset: look.preset,
    font: look.font ?? PRESET_DEFAULTS[look.preset].font,
    theme: look.theme,
    cover: images?.cover ?? null,
    avatar: images?.avatar ?? null,
    welcomeMedia: media
      ? {
          kind: media.kind,
          title: media.title,
          url: media.url,
          alt: media.alt,
          caption: media.caption,
          durationSec: media.durationSec,
          width: media.width,
          height: media.height,
        }
      : null,
  };
}

/** "Contact your local emergency number (or services)" becomes "call 112", for India. */
export function indiaEmergencyWording(text: string): string {
  return text.replace(
    /\b(contact|call) your local emergency (number|services)\b/gi,
    'call 112',
  );
}

/**
 * The disclaimer a page must show: the pack's own text, or the owner's stored wording when it still
 * contains it (the draft lock only lets an owner lengthen it). Null without a pack that needs one.
 */
export function requiredDisclaimer(
  safetyPack: string | null | undefined,
  stored: string | null | undefined,
): string | null {
  const required = packFor(safetyPack)?.disclaimer?.trim();
  if (!required) return null;
  const own = (stored ?? '').trim();
  return own && own.includes(required) ? own : required;
}

/**
 * How the page looks to a visitor (stage 7). No subtitle, avatar, disclaimer (the fixed crisis
 * notice owns that), footer link, cover, theme or heading style: stored values of those are inert.
 */
export interface PublicBranding {
  /** The business's name. */
  title: string;
  /** The name on the bot's replies (the assistant's name). */
  assistantName: string;
  logoUrl: string | null;
  /** The colour to paint with: the owner's accent, darkened until white text reads on it. */
  accentColour: string;
  /** The owner's accent as chosen. */
  accent: string;
  /** Same as `accentColour`, named for what it is. */
  accentContrast: string;
  /** One short welcome line; empty when the owner set none. */
  welcome: string;
  /** Image URLs on the public image route; no ids. */
  look: PublicLook;
}

/**
 * CP1: how the page looks. The web app holds each preset's colours; this names the preset and the
 * owner's controls. A page saved before CP1 is Minimal, light, with its own colour and logo.
 */
export interface PublicLook {
  /** The colour to paint fills with (buttons, the person's messages). Never used for text. */
  accent: string;
  /** The text colour on `accent`: white or near-black, whichever reads at 4.5:1. */
  onAccent: string;
  logo: AvailableBotPage['brandImages']['logo'];
  preset: PagePreset;
  /** The owner's font, or the preset's. */
  font: PageFont;
  theme: PageTheme;
  cover: AvailableBotPage['brandImages']['cover'];
  avatar: PublicImage | null;
  /** The welcome's picture or sound, with a link signed for an hour. */
  welcomeMedia: Omit<WelcomeMedia, 'id'> | null;
}

type SessionState = 'ready' | 'needs_email' | 'needs_code';

export interface PublicSession {
  state: SessionState;
  /** Whether the pre-chat questions still have to be answered before the first message. */
  intakeDone: boolean;
  /** The masked email the visitor verified, for "Signed in as a***@example.com". */
  signedInAs: string | null;
  /** WA-C §4: their first name from the access list, after signing in by WhatsApp. */
  signedInName?: string | null;
  /**
   * The website widget's visitor token, only when it asked because its browser drops even the
   * partitioned cookie (chunk 13). Held in the frame's memory, never stored.
   */
  visitorToken?: string;
  /**
   * CR4: a signed-in invited person's own share of the assistant's budget, as a percentage (never
   * dollars; TEXTS-CR4 C5–C7). Null for visitors, the team, and an assistant with no budget.
   */
  share?: { pctLeft: number; usedUp: boolean; organisation: string } | null;
}

/** What the widget's loader draws the bubble from. No ids, nothing internal. */
export interface WidgetConfig {
  position: 'right' | 'left';
  label: string;
  autoOpenSeconds: number | null;
  showOnPhones: boolean;
  accent: string;
  logo: string | null;
  /** The business, for the panel's title ("Chat with {business}"). */
  title: string;
  /** The bot page; the panel frames it with `?embed=1`. */
  pageUrl: string;
}

/** The widget asks for its token in the session answer with this header (its cookie check failed). */
const EMBED_TOKEN_HEADER = 'x-ally-embed-token';

/** A source under an answer: what it's called, and a link when the document has one. */
export interface PublicCitation {
  title: string;
  url: string | null;
  /** MD1 (P6): "p. 4" or "pp. 4-5", on a care-team assistant only. */
  pages?: string;
}

export interface PublicMessage {
  id: string;
  /** `agent_human`: a team member replying from the inbox (chunk 11a). */
  role: 'user' | 'assistant' | 'agent_human';
  /** For a team member's reply: "{first name} from {business}", or the business. */
  sender?: string;
  text: string;
  citations: PublicCitation[];
  createdAt: string;
  /** Whether "Was this helpful?" shows under it (chunk Q2a): never on a crisis reply. */
  rateable: boolean;
  /** S-168: the visitor's own rating of it, so a resumed chat shows the thumb still pressed. */
  rating?: 'up' | 'down';
  /** CP1: a crisis reply, shown in the fixed crisis style (no picture, no media, no look). */
  crisis?: true;
  /**
   * TF1 round 2 (Sahyog N-11): the card and parts the reply showed when it was sent, kept with it
   * (`retrieval_meta.page_card`) so a reload draws them again. Only the latest reply's buttons
   * can be tapped, and a token past its 30 minutes says so.
   */
  confirmation?: PublicConfirmation;
  parts?: ReplyParts;
  /** MM1: the library file this reply carried, with links signed again for this load. */
  media?: PublicMedia;
}

/** What a reply showed beside its text, kept on its stored message for a reload (N-11). */
const PAGE_CARD = 'page_card';

/** The stream's `final`: the reply as stored, never the run behind it. */
/** The bot page and the widget show the start notice above the chat, so no reply repeats it. */
const SHOWS_NOTICE_ABOVE_CHAT = true;

export interface PublicFinal {
  reply: string;
  citations: PublicCitation[];
  messageId: string;
  conversationId: string;
  /** Whether "Was this helpful?" shows under it (chunk Q2a). */
  rateable: boolean;
  /** CP1: a crisis reply, shown in the fixed crisis style. */
  crisis?: true;
  /** A team member has this chat (chunk 11a): no reply now; theirs comes on the visitor stream. */
  held?: boolean;
  /**
   * What the assistant did for this reply, for its "what I did" line (chunk 6b). Absent for a v1,
   * crisis or Safety reply, a template, or one that did nothing worth showing.
   */
  steps?: PublicStep[];
  /** A booking or change made in this reply, from the stored record (chunk 6b). */
  confirmation?: PublicConfirmation;
  /** BT1: chips and cards built from what the run's tools did; each button carries its token. */
  parts?: ReplyParts;
  /** MM1: the library file that goes with this reply (a photo, video, recording or PDF). */
  media?: PublicMedia;
  /**
   * Stage 6: the turn was blocked and `reply` is the fixed notification (no model call), or on a
   * crisis keyword the crisis reply. The page shows it with the crisis information.
   */
  blocked?: 'OUT_OF_CREDITS' | 'REMOVED_FROM_LIST';
  /** TF1 round 2 (Saathi B-2): the name this reply saved, for "Your name: … · Remove". */
  name?: string;
  /** UX2 (§8): the memory consent question, as its own small card with two buttons. */
  /** FX1 N27: `yes` and `no` only on a question; a notice that memory is on has neither. */
  consent?: { messageId: string; text: string; yes?: string; no?: string };
}

/** The bot page's refusals, mapped onto the repo's `ErrorCode` contract (see error-code.enum.ts). */
const PUBLIC_ERRORS = {
  not_found: ErrorCode.BOT_PAGE_NOT_FOUND,
  bot_check_failed: ErrorCode.BOT_PAGE_BOT_CHECK_FAILED,
  start_again: ErrorCode.BOT_PAGE_START_AGAIN,
  not_allowed: ErrorCode.BOT_PAGE_NOT_ALLOWED,
  // Stage 6: a verified visitor taken off the list sends a message: the fixed notification.
  not_on_list: ErrorCode.BOT_PAGE_NOT_ON_LIST,
  out_of_credits: ErrorCode.BOT_PAGE_OUT_OF_CREDITS,
  code_wrong: ErrorCode.BOT_PAGE_CODE_WRONG,
  code_expired: ErrorCode.BOT_PAGE_CODE_EXPIRED,
  code_too_many: ErrorCode.BOT_PAGE_CODE_TOO_MANY,
  email_failed: ErrorCode.BOT_PAGE_EMAIL_UNAVAILABLE,
  rate_limited: ErrorCode.BOT_PAGE_THROTTLED,
  busy: ErrorCode.BOT_PAGE_BUSY_UNAVAILABLE,
  too_long: ErrorCode.BOT_PAGE_MESSAGE_TOO_LONG,
  intake_required: ErrorCode.BOT_PAGE_INTAKE_REQUIRED,
  intake_invalid: ErrorCode.BOT_PAGE_INTAKE_INVALID,
  not_rateable: ErrorCode.BOT_PAGE_NOT_RATEABLE,
  host_not_allowed: ErrorCode.BOT_PAGE_HOST_NOT_ALLOWED,
} as const;

export type PublicErrorCode = keyof typeof PUBLIC_ERRORS;

/**
 * A refusal the page can explain: `errorCode` says what happened (the page has its own words for
 * each), `details` carries what it needs to say it (the longest message, the question that was
 * refused), and `retryAfterSeconds` becomes the Retry-After header.
 */
export function publicError(
  status: HttpStatus,
  code: PublicErrorCode,
  extra: {
    retryAfterSeconds?: number;
    details?: Record<string, unknown>;
    message?: string;
  } = {},
): HttpException {
  return new HttpException(
    {
      statusCode: status,
      error: code,
      message: extra.message ?? code.replace(/_/g, ' '),
      errorCode: PUBLIC_ERRORS[code],
      ...(extra.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: extra.retryAfterSeconds }
        : {}),
      ...(extra.details ? { details: extra.details } : {}),
    },
    status,
  );
}

/** The bot page's channel: it streams, and shows longer replies than WhatsApp. */
export const WEB_CHANNEL: ChatChannel = {
  type: 'web',
  capabilities: {
    streaming: true,
    showsSources: true,
    maxReplyChars: BOT_PAGE_BOUNDS.maxReplyChars,
    media: true,
  },
};

/** A visitor allowed to chat, with who they turned out to be. */
interface ReadyVisitor {
  visitor: BotPageVisitor;
  email: string | null;
  eligibility: BotPageEligibility;
  /** WA-C §4: the number they proved on WhatsApp, when they signed in that way. */
  phone?: string | null;
  /** WA-C §4: the name the owner gave their phone on the list, for "You're in, Rohan". */
  name?: string | null;
  /**
   * FX2 M2: signed in, but since taken off the list. Only a message gets this far (`admit`), so
   * the engine runs the crisis check and answers with the crisis reply or the invitation line.
   */
  removed?: boolean;
}

/**
 * The bot page's public side (chunk 12b): sessions, codes, pre-chat answers and messages.
 *
 * A channel like WhatsApp inbound, in the same order: the page and bot are available, the visitor
 * may use it, the limits allow it, the message is stored, the engine decides (crisis keywords, the
 * classifier and the held tokens all live in the engine), the reply is stored, gaps are filed and
 * alerts raised. Visitors see replies and sources; runs, steps and settings stay in the dashboard.
 */
@Injectable()
export class BotPagePublicService {
  private readonly logger = LoggerService.getInstance(
    BotPagePublicService.name,
  );

  constructor(
    private readonly pages: BotPageService,
    private readonly pageAccess: BotPageAccessService,
    private readonly visitors: BotPageVisitorService,
    private readonly otp: BotPageOtpService,
    private readonly limits: BotPageRateLimitService,
    private readonly turnstile: TurnstileService,
    private readonly conversations: ConversationService,
    private readonly engine: ChatbotEngineService,
    private readonly eventEmitter: EventEmitter2,
    private readonly config: AppConfigService,
    private readonly leads: LeadAlertService,
    private readonly handover: HandoverService,
    private readonly inboxEvents: InboxEventsService,
    @InjectRepository(WaUnansweredQuestion)
    private readonly unansweredRepository: Repository<WaUnansweredQuestion>,
    // Memory, light (chunk 8a). Optional so older test wiring still builds the service.
    @Optional() private readonly memory?: MemoryService,
    @Optional() private readonly summaries?: SummaryService,
    // The confirmation card (chunk 6b). Optional, like memory, for older test wiring.
    @Optional() private readonly listTools?: ListToolsService,
    // Stage 5: erase in chat, memory consent, conflicts. Optional for older test wiring.
    @Optional() private readonly privacy?: ChatPrivacyService,
    @Optional() private readonly answerConflict?: AnswerConflictService,
    // Stage 7: "Sites it has loaded on". Optional for older test wiring.
    @Optional() private readonly widgetSites?: WidgetSitesService,
    // BT1: taps and a reply's chips and cards. Optional for older test wiring.
    @Optional() private readonly actions?: ActionsService,
    @Optional() private readonly parts?: ActionPartsService,
    // WA-C §4: signing in by a WhatsApp message on invite-only pages. Optional for older wiring.
    @Optional() private readonly waSignIn?: WaSignInService,
    // CR4: an invited person's own share, shown on the page. Optional for older wiring.
    @Optional() private readonly ledger?: LedgerService,
    // MM1: a reply's library file. Optional for older wiring.
    @Optional() private readonly mediaDelivery?: MediaDeliveryService,
    // The start cards of a new chat. Optional for older wiring.
    @Optional() private readonly startCardsService?: StartCardsService,
  ) {}

  async page(slug: string): Promise<AvailableBotPage> {
    const available = await this.pages.findAvailable(slug);
    if (!available) {
      // Stage 4: an archived or paused assistant shows its off message with the crisis
      // information, which can't be removed, rather than a bare "not found".
      const off = await this.pages.findOff?.(slug).catch(() => null);
      if (off) {
        throw publicError(HttpStatus.NOT_FOUND, 'not_found', {
          details: {
            assistantOff: off.reason,
            offMessage: offMessage(off.chatbot as never, 'en'),
          },
        });
      }
      throw publicError(HttpStatus.NOT_FOUND, 'not_found');
    }
    return available;
  }

  view(available: AvailableBotPage): PublicBotPage {
    const { page, settings } = available;
    // `findAvailable` has already put the contrast-corrected accent and the stored logo's URL
    // into `branding`.
    const paint = settings.branding.accentColour;
    return {
      slug: page.slug,
      publicId: page.publicId,
      access: page.access,
      branding: {
        title: settings.branding.title,
        assistantName: settings.branding.assistantName,
        logoUrl: settings.branding.logoUrl,
        accentColour: paint,
        accent: settings.brand?.accent ?? paint,
        accentContrast: paint,
        welcome: welcomeOf(settings.branding.welcome, available.chatbot),
        look: lookFor(settings, paint, available.brandImages),
      },
      suggestedQuestions: settings.suggestedQuestions,
      // RX1 K4: one chip per language the bot replies in, not a fixed English/हिंदी/Hinglish.
      ...(languageChoiceOf(available.chatbot as never).length
        ? { languageChoice: languageChoiceOf(available.chatbot as never) }
        : {}),
      prechat: settings.prechat,
      maxMessageChars: Math.min(
        settings.limits.maxMessageChars,
        BOT_PAGE_BOUNDS.maxMessageChars,
      ),
      language: pageLanguageOf(settings.language, available.chatbot),
      turnstileSiteKey:
        page.access === BotPageAccess.PUBLIC ? this.turnstile.siteKey : null,
      // FX1 N31 (decided 3 Dec, replaces R6 here): the one stop-screen block. In India 112 and
      // Tele-MANAS 14416 first, then the builder's confirmed numbers; elsewhere the builder's.
      crisis: {
        // FX17 B5: the one resolver, the same numbers as the crisis reply and every preview.
        numbers: supportNumbers(
          available.chatbot.settings,
          available.botSettings as never,
        ),
        helplineUrl: CRISIS_LINK,
        // UX2 stop 2 (approved 28 Nov): a compact line for assistants without the Mental health
        // pack; helplines keep the full block. Never hidden either way.
        compact: !isHelplinePack(available.chatbot.safetyPack),
      },
      ...this.notices(available),
    };
  }

  /**
   * The page's fixed notice and its pack's required disclaimer. When the notice already carries
   * the disclaimer (the owner's wording includes it), `disclaimer` is null so it isn't shown twice:
   * the pack's text is on the page either way.
   */
  private notices(
    available: AvailableBotPage,
  ): Pick<PublicBotPage, 'notice' | 'disclaimer'> {
    const { settings, chatbot } = available;
    const notice = startNotice({
      // TF1 P3: "Reply STOP to opt out" is WhatsApp's; on the page there's nothing to reply STOP to.
      disclaimer: withoutStopLine(
        available.botSettings?.disclaimerText ??
          chatbot.settings?.disclaimerText ??
          '',
      ),
      language: replyLanguageOf('', settings.language),
      // FX21 TA-24: the organisation's own name; the page title (the bot's name) only without one.
      organisation:
        available.organisation || settings.branding.title || chatbot.name,
      reviewed: Boolean(chatbot.reviewNoticeAt),
    });
    const disclaimer = requiredDisclaimer(
      chatbot.safetyPack,
      settings.branding.disclaimer,
    );
    const required = packFor(chatbot.safetyPack)?.disclaimer?.trim() ?? '';
    const inNotice = Boolean(required) && notice.includes(required);
    // In India the first screen says "call 112" (24 Nov). Rewritten as it is served, so the stored
    // wording and the pack lock that checks it stay as they are.
    const local = isIndiaAssistant(chatbot.settings)
      ? indiaEmergencyWording
      : (text: string) => text;
    return {
      notice: local(notice),
      disclaimer: inNotice || !disclaimer ? null : local(disclaimer),
    };
  }

  // ── session and codes ─────────────────────────────────────────────────

  async session(
    slug: string,
    dto: BotPageSessionDto,
    req: Request,
    res: Response,
  ): Promise<PublicSession> {
    const available = await this.page(slug);
    const { page, chatbot } = available;
    const embed = this.embedOf(available, req, dto.embed);
    let visitor = await this.visitors.read(req, chatbot.id);
    // Only a new start or a code request counts: a returning visitor reopening the page doesn't.
    if (!visitor || dto.email) {
      await this.ipLimit(req, 'session', BOT_PAGE_IP_LIMITS.session.perHour);
    }
    if (visitor) visitor = { ...visitor, embed };

    if (page.access === BotPageAccess.PUBLIC) {
      if (!visitor) {
        if (!(await this.turnstile.verify(dto.turnstileToken, req.ip))) {
          throw publicError(HttpStatus.FORBIDDEN, 'bot_check_failed');
        }
        visitor = { ...this.visitors.newVisitor(chatbot.id), embed };
      }
      const issued = await this.issueVisitor(available, res, visitor);
      return withToken(
        req,
        issued,
        await this.sessionFor(available, {
          visitor: issued,
          email: null,
          eligibility: { eligible: true },
        }),
      );
    }

    // WA-C §4: a visitor who just proved their number on WhatsApp is signed in by this request.
    const fromWhatsApp = visitor
      ? await this.collectWhatsApp(available, visitor, res, req)
      : null;
    if (fromWhatsApp) return fromWhatsApp;

    // Organisation and invite pages: a visitor who proved an email recently, and still may, is in.
    if (visitor?.verifiedAt) {
      const ready = await this.recheck(available, visitor);
      if (ready) {
        const issued = await this.issueVisitor(available, res, visitor);
        return withToken(req, issued, await this.sessionFor(available, ready));
      }
    }

    if (!dto.email) {
      return { state: 'needs_email', intakeDone: false, signedInAs: null };
    }
    const email = BotPageAccessService.tryNormaliseEmail(dto.email);
    if (!email) throw publicError(HttpStatus.BAD_REQUEST, 'not_allowed');

    if (!visitor) visitor = { ...this.visitors.newVisitor(chatbot.id), embed };
    // A new code for an address the visitor typed: whatever they had proved before no longer counts.
    const issued = await this.issueVisitor(available, res, {
      ...visitor,
      verifiedAt: null,
    });

    const eligibility = await this.pageAccess.eligibility(page, email);
    if (eligibility.eligible) {
      // Not awaited, and its outcome never changes the answer (D4): a per-address cap or a failed
      // email on a listed address would otherwise answer differently from an unlisted one, and
      // the time an email takes would too. Logged for the team instead.
      void this.otp
        .send(chatbot.id, email, {
          title: available.settings.branding.title,
          logoUrl: available.settings.branding.logoUrl,
          accentColour: available.settings.branding.accentColour,
        })
        .then((sent) => {
          if (sent === 'too_many' || sent === 'failed') {
            this.logger.warn(
              `Bot page ${page.slug}: sign-in code not sent (${sent})`,
            );
          }
        })
        .catch((error: unknown) =>
          this.logger.warn(
            `Bot page ${page.slug}: sign-in code not sent (${
              error instanceof Error ? error.message : 'error'
            })`,
          ),
        );
    }
    // The same answer whether or not the address may use the page, so the page can't be used to
    // find out who is invited.
    return withToken(req, issued, {
      state: 'needs_code',
      intakeDone: false,
      signedInAs: null,
    });
  }

  async verify(
    slug: string,
    dto: BotPageVerifyDto,
    req: Request,
    res: Response,
  ): Promise<PublicSession> {
    const available = await this.page(slug);
    await this.ipLimit(req, 'verify', BOT_PAGE_IP_LIMITS.verify.perHour);
    const embed = this.embedOf(available, req, dto.embed);
    const read = await this.visitors.read(req, available.chatbot.id);
    if (!read || available.page.access === BotPageAccess.PUBLIC) {
      throw publicError(HttpStatus.UNAUTHORIZED, 'start_again');
    }
    const visitor = { ...read, embed };
    const email = BotPageAccessService.tryNormaliseEmail(dto.email);
    if (!email) throw publicError(HttpStatus.BAD_REQUEST, 'code_wrong');

    const result = await this.otp.check(available.chatbot.id, email, dto.code);
    if (result !== 'ok') {
      const code =
        result === 'wrong'
          ? 'code_wrong'
          : result === 'expired'
            ? 'code_expired'
            : 'code_too_many';
      throw publicError(HttpStatus.BAD_REQUEST, code);
    }
    // A code is only ever sent to an eligible address, but access can change in ten minutes.
    const eligibility = await this.pageAccess.eligibility(
      available.page,
      email,
    );
    if (!eligibility.eligible) {
      throw publicError(HttpStatus.FORBIDDEN, 'not_allowed');
    }
    const now = new Date();
    await this.conversations.resolveVerifiedContact(
      { chatbotId: available.chatbot.id },
      { channel: ConversationChannel.EMAIL, externalId: email },
      { channel: ConversationChannel.WEB, externalId: visitor.id },
      now,
    );
    const verified = await this.issueVisitor(available, res, {
      ...visitor,
      verifiedAt: now,
    });
    this.logger.info(
      `Bot page ${available.page.slug}: visitor ${BotPageVisitorService.logTag(visitor.id)} verified (${email.slice(email.lastIndexOf('@'))})`,
    );
    return withToken(
      req,
      verified,
      await this.sessionFor(available, {
        visitor: verified,
        email,
        eligibility,
      }),
    );
  }

  /**
   * Signs a visitor in without an emailed code, for someone the caller has already identified (a
   * signed-in dashboard user who is the invitee). The same result as a good code: the address must
   * still be eligible for the page, and the visitor cookie is issued as verified. Public pages need
   * nothing and are left alone.
   */
  async enterAs(
    slug: string,
    emailAddress: string,
    req: Request,
    res: Response,
  ): Promise<{ entered: boolean }> {
    const available = await this.page(slug);
    if (available.page.access === BotPageAccess.PUBLIC)
      return { entered: true };
    const email = BotPageAccessService.tryNormaliseEmail(emailAddress);
    if (!email) return { entered: false };
    const eligibility = await this.pageAccess.eligibility(
      available.page,
      email,
    );
    if (!eligibility.eligible) return { entered: false };
    const read = await this.visitors.read(req, available.chatbot.id);
    const visitor = read ?? this.visitors.newVisitor(available.chatbot.id);
    const now = new Date();
    await this.conversations.resolveVerifiedContact(
      { chatbotId: available.chatbot.id },
      { channel: ConversationChannel.EMAIL, externalId: email },
      { channel: ConversationChannel.WEB, externalId: visitor.id },
      now,
    );
    await this.issueVisitor(available, res, { ...visitor, verifiedAt: now });
    return { entered: true };
  }

  // ── pre-chat, resume, new chat ────────────────────────────────────────

  async intake(
    slug: string,
    dto: BotPageIntakeDto,
    req: Request,
  ): Promise<{ intakeDone: true }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    let intake: StoredIntake;
    try {
      intake = validateIntake(available.settings.prechat, dto.answers);
    } catch (error) {
      if (error instanceof IntakeError) {
        throw publicError(HttpStatus.BAD_REQUEST, 'intake_invalid', {
          message: error.message,
          details: { field: error.fieldId },
        });
      }
      throw error;
    }
    const contact = await this.contactOf(available, ready, true);
    const conversation = await this.conversations.openConversation(
      available.chatbot.id,
      contact!.id,
      ConversationChannel.WEB,
      { idleWindowMinutes: available.botSettings.conversationIdleMinutes },
    );
    await this.conversations.setMetadata(conversation.id, {
      intake,
      ...sourceOf(ready, conversation),
    });
    // The name they gave before the chat is the contact's, unless it has one (chunk 8a): the
    // assistant then knows it and never asks again.
    const name = intakeName(intake);
    if (name)
      await this.memory?.nameIfUnnamed(available.chatbot.id, contact!.id, name);
    return { intakeDone: true };
  }

  async conversation(
    slug: string,
    req: Request,
  ): Promise<{
    conversationId: string | null;
    messages: PublicMessage[];
    /** TF1 round 2 (Saathi B-2): the name the assistant keeps for them, shown with Remove. */
    name?: string | null;
  }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    const contact = await this.contactOf(available, ready, false);
    const name = contact?.displayName?.trim() || null;
    const current = contact
      ? await this.conversations.currentConversation(
          available.chatbot.id,
          contact.id,
          ConversationChannel.WEB,
          available.botSettings.conversationIdleMinutes,
        )
      : null;
    if (!current) return { conversationId: null, messages: [], name };
    const rows = await this.conversations.recentMessages(
      current.id,
      BOT_PAGE_BOUNDS.resumeMessages,
    );
    const messages: PublicMessage[] = rows
      .filter((row) => row.text?.trim())
      .map((row) => ({
        id: row.id,
        role:
          row.role === ConversationMessageRole.USER
            ? 'user'
            : row.role === ConversationMessageRole.AGENT_HUMAN
              ? 'agent_human'
              : 'assistant',
        ...(row.role === ConversationMessageRole.AGENT_HUMAN
          ? { sender: String(row.retrievalMeta?.sender_label ?? '') }
          : {}),
        text: row.text,
        citations: publicCitations(row.citations, {
          pages: careTeamCheck(
            available.chatbot.safetyPack,
            'page.citation_pages',
          ),
        }),
        createdAt: row.createdAt.toISOString(),
        // Good Bots phase 5: as the bot's Feedback from people setting says (`feedback-asks.ts`).
        rateable:
          row.role !== ConversationMessageRole.USER &&
          asksFeedback(available.chatbot.settings, 'web', {
            handledBy: row.handledBy ?? '',
            sessionEnded: sessionEndedIn(row.retrievalMeta),
          }),
        ...(row.role === ConversationMessageRole.ASSISTANT &&
        row.handledBy === WaHandledBy.CRISIS
          ? { crisis: true as const }
          : {}),
        ...(row.role === ConversationMessageRole.ASSISTANT
          ? pageCardOf(row.retrievalMeta)
          : {}),
      }));
    // MM1: each reply's file, with links signed again for this load.
    if (this.mediaDelivery) {
      const byId = new Map(rows.map((row) => [row.id, row]));
      await Promise.all(
        messages.map(async (message) => {
          const stored = byId.get(message.id)?.retrievalMeta?.[PAGE_MEDIA] as
            | { id?: string; title?: string }
            | undefined;
          if (message.role !== 'assistant' || !stored?.id) return;
          const media = await this.mediaDelivery!.storedView(
            available.chatbot.id,
            stored,
          );
          if (media) message.media = media;
        }),
      );
    }
    // S-168: the thumbs they already pressed, so a reload doesn't show them unrated.
    const rateable = messages.filter((m) => m.rateable).map((m) => m.id);
    if (rateable.length) {
      const rated = ((await this.unansweredRepository.manager.query(
        FEEDBACK_OF_MESSAGES,
        [current.id, rateable],
      )) ?? []) as { message_id: string; rating: 'up' | 'down' }[];
      const byId = new Map(rated.map((r) => [r.message_id, r.rating]));
      for (const message of messages) {
        const rating = byId.get(message.id);
        if (rating) message.rating = rating;
      }
    }
    return { conversationId: current.id, name, messages };
  }

  /**
   * "Your name: Asha · Remove" on the bot page (TF1 round 2, Saathi B-2): the name the assistant
   * keeps for this visitor goes, and nothing fills it back until they give it again.
   */
  async forgetName(slug: string, req: Request): Promise<{ ok: true }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    const contact = await this.contactOf(available, ready, false);
    if (contact && this.memory) {
      await this.memory.forgetName(available.chatbot.id, contact.id);
    }
    return { ok: true };
  }

  /**
   * RX1 G2: "Sign out" on the chat page. Clears the visitor's cookie and revokes its token; the
   * conversation stays on the server for the team, and the next visit starts as a stranger.
   * Answers the same with or without a visitor, so it can't be used to probe one.
   */
  async signOut(
    slug: string,
    req: Request,
    res: Response,
  ): Promise<{ ok: true }> {
    const available = await this.page(slug);
    const visitor = await this.visitors.read(req, available.chatbot.id);
    await this.visitors.signOut(res, available.chatbot.id, visitor);
    return { ok: true };
  }

  /**
   * RX1 G2 (decision 8): sign people out when they close the page. The owner's choice, and on by
   * default for a Mental health pack assistant, where a shared phone is the common risk.
   */
  static signsOutOnClose(available: AvailableBotPage): boolean {
    return (
      available.settings.signOutOnClose ??
      isHelplinePack(available.chatbot.safetyPack)
    );
  }

  /** Sign the visitor, as a session cookie when the page signs people out on close. */
  private issueVisitor(
    available: AvailableBotPage,
    res: Response,
    visitor: BotPageVisitor,
  ): Promise<IssuedVisitor> {
    return this.visitors.issue(res, {
      ...visitor,
      sessionOnly: BotPagePublicService.signsOutOnClose(available),
    });
  }

  async newConversation(slug: string, req: Request): Promise<{ ok: true }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    const contact = await this.contactOf(available, ready, false);
    if (!contact) return { ok: true };
    const current = await this.conversations.currentConversation(
      available.chatbot.id,
      contact.id,
      ConversationChannel.WEB,
      available.botSettings.conversationIdleMinutes,
    );
    // FX21 TA-7: a chat flagged for a person (a crisis among them) stays open for the team; the
    // visitor still gets a new chat. Anything else closes, as before.
    if (current) await this.conversations.leaveForNewChat(current.id);
    return { ok: true };
  }

  // ── a message ─────────────────────────────────────────────────────────

  /**
   * Everything that can refuse a message, before any of it is stored or streamed: the page, the
   * visitor, the length, the limits, and the pre-chat questions. Refusals are plain HTTP errors
   * with a `code`, so the page can explain them. A crisis keyword message (R1) skips the limits and
   * the pre-chat questions.
   */
  async admit(
    slug: string,
    text: string,
    req: Request,
    res: Response,
  ): Promise<{
    available: AvailableBotPage;
    ready: ReadyVisitor;
    text: string;
    /** FX21 H1: a page limit let this message through on a crisis verdict. */
    gateVerdict?: GateVerdict;
  }> {
    const available = await this.page(slug);
    // FX2 M2: a signed-in person taken off the list still reaches the engine, which runs the crisis
    // check (keywords, then the classifier) before the invitation line. Before FX2 the page refused
    // them here, so an at-risk message had no crisis check at all.
    const ready = await this.requireReady(available, req, {
      removedCode: 'not_on_list',
      allowRemoved: true,
    });
    const trimmed = (text ?? '').trim();
    const max = Math.min(
      available.settings.limits.maxMessageChars,
      BOT_PAGE_BOUNDS.maxMessageChars,
    );
    if (!trimmed || trimmed.length > max) {
      throw publicError(HttpStatus.BAD_REQUEST, 'too_long', {
        details: { max },
      });
    }

    // FX21 H1 (TA-1): every limit of the page's own, in the order they always ran, through one
    // gate. Only when one of them would refuse does the full crisis check run (`crisisAtGate`: the
    // crisis templates, the keyword rules in every language, then the classifier). A crisis is let
    // through to the engine, with its verdict; anything else is refused exactly as before. Before,
    // only a reply-template keyword (English and Hindi) got past, so a Marathi crisis at the daily
    // limit got 429, was never stored, and nobody was told.
    const refusal = await this.firstRefusal(available, ready, req);
    let gateVerdict: GateVerdict | undefined;
    if (refusal) {
      const found = await this.crisisAtGate(available, ready, trimmed);
      if (!found) throw refusal;
      if (found.kind === 'verdict') {
        gateVerdict = { verdict: found.verdict, path: found.path };
      }
    }

    await this.visitors.rotateIfDue(res, ready.visitor);
    return {
      available,
      ready,
      text: trimmed,
      ...(gateVerdict ? { gateVerdict } : {}),
    };
  }

  /**
   * FX21 H1: the first of the page's own limits that would refuse this message, as the error the
   * page reads, or null. The IP limit, the person's hourly and daily limits, the pre-chat questions
   * and the bot's daily cap, in that order. Nothing here may be thrown before `crisisAtGate` has
   * run: `admit` is the only caller.
   */
  private async firstRefusal(
    available: AvailableBotPage,
    ready: ReadyVisitor,
    req: Request,
  ): Promise<HttpException | null> {
    const ip = await this.ipRefusal(
      req,
      'messages',
      BOT_PAGE_IP_LIMITS.messages.perHour,
    );
    if (ip) return ip;
    const perVisitor = await this.limits.hourly(
      `v:${available.chatbot.id}:${ready.visitor.id}`,
      available.settings.limits.messagesPerVisitorPerHour,
    );
    if (!perVisitor.allowed) {
      return publicError(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', {
        retryAfterSeconds: perVisitor.retryAfterSeconds,
      });
    }
    const perDay = await this.limits.daily(
      `v:${available.chatbot.id}:${ready.visitor.id}`,
      available.settings.limits.messagesPerVisitorPerDay ??
        DEFAULT_BOT_PAGE_LIMITS.messagesPerVisitorPerDay,
    );
    if (!perDay.allowed) {
      return publicError(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', {
        retryAfterSeconds: perDay.retryAfterSeconds,
        details: { window: 'day' },
      });
    }
    // The pre-chat questions: they still apply to the next message after a crisis one.
    if (!ready.removed && intakeRequired(available.settings.prechat)) {
      const contact = await this.contactOf(available, ready, false);
      const current = contact
        ? await this.conversations.currentConversation(
            available.chatbot.id,
            contact.id,
            ConversationChannel.WEB,
            available.botSettings.conversationIdleMinutes,
          )
        : null;
      const done =
        Boolean(current?.metadata?.intake) ||
        Boolean(contact && (await this.latestIntake(contact.id)));
      if (!done) return publicError(HttpStatus.CONFLICT, 'intake_required');
    }
    const cap = await this.limits.dailyCap(
      available.chatbot.id,
      available.settings.limits.dailyCapPerBot,
    );
    if (!cap.allowed)
      return publicError(HttpStatus.SERVICE_UNAVAILABLE, 'busy');
    return null;
  }

  /**
   * FX21 H1: the engine's gate check for this message, with the open conversation's history. Its
   * classifier call is a blocked turn's (Costs: `crisis_check_blocked`). Never throws: a failure
   * is "unknown", which lets the message through.
   */
  private async crisisAtGate(
    available: AvailableBotPage,
    ready: ReadyVisitor,
    text: string,
  ): Promise<Awaited<ReturnType<ChatbotEngineService['crisisAtGate']>>> {
    const { chatbot, botSettings } = available;
    try {
      const contact = await this.contactOf(available, ready, false);
      const conversation = contact
        ? await this.conversations.currentConversation(
            chatbot.id,
            contact.id,
            ConversationChannel.WEB,
            botSettings.conversationIdleMinutes,
          )
        : null;
      const history = conversation
        ? await this.conversations.recentHistory(conversation.id)
        : [];
      return await usageContext.with(
        {
          channel: ready.visitor.embed
            ? UsageChannel.BUBBLE
            : UsageChannel.BOT_PAGE,
          runKind: UsageKind.CUSTOMER_REPLY,
          chatbotId: chatbot.id,
          creatorUserId: chatbot.createdBy ?? null,
        },
        () =>
          this.engine.crisisAtGate({
            chatbot: { ...chatbot, accessMode: ChatbotAccessMode.ANYONE },
            settings: botSettings,
            text,
            history,
            sender: {
              externalId: ready.visitor.id,
              label: `bot page visitor ${BotPageVisitorService.logTag(ready.visitor.id)}`,
            },
            channel: WEB_CHANNEL,
            ...(conversation ? { conversationId: conversation.id } : {}),
          }),
      );
    } catch {
      return { kind: 'unknown' };
    }
  }

  /**
   * Answer one admitted message and store both sides. With `live`, status codes and checked text
   * stream as they happen; the result is the same object either way, and it is the stream's
   * `final`.
   */
  async respond(
    admitted: {
      available: AvailableBotPage;
      ready: ReadyVisitor;
      text: string;
      /** BT1: a tap's token; `text` is then the label tapped. */
      action?: string;
      /** FX21 H1: a page limit let this message through on a crisis verdict. */
      gateVerdict?: GateVerdict;
    },
    live?: LiveReply,
  ): Promise<PublicFinal> {
    const { available, ready } = admitted;
    const { chatbot, botSettings } = available;
    const contact = (await this.contactOf(available, ready, true))!;
    const conversation = await this.openWithIntake(available, contact, ready);
    // BT1: a tap counts only in its own conversation, for its own person; the message stored and
    // answered is what it stands for ("Confirm", "I'd like to change it.").
    const tap =
      admitted.action && this.actions
        ? await this.actions.redeem(admitted.action, {
            chatbotId: chatbot.id,
            conversationId: conversation.id,
            contactId: contact.id,
          })
        : undefined;
    const text = tap?.ok ? tap.claims.text : admitted.text;

    const inbound = await this.conversations.appendMessage(conversation.id, {
      channel: ConversationChannel.WEB,
      direction: WaMessageDirection.INBOUND,
      role: ConversationMessageRole.USER,
      // MD1 (P16, D5): on a care-team assistant the stored message has its identifiers masked.
      // The crisis keyword checks (admit, privacy, the engine) read `text`, the original.
      text: careTeamCheck(chatbot.safetyPack, 'care.mask_identifiers')
        ? maskPersonalData(text)
        : text,
      status: WaMessageStatus.PROCESSING,
    });

    const startedAt = Date.now();
    let decision: ChatbotDecision;
    let isFirstMessage = false;
    // Stage 5: erase in chat (the signed-in visitor's contact) and the consent answer, after the
    // free crisis keyword check. Model-free fixed replies; the engine does not run for them.
    const fixed = this.privacy
      ? await this.privacy.beforeTurn({
          chatbot,
          conversationId: conversation.id,
          contactId: contact.id,
          email: ready.email,
          text,
          crisisKeyword:
            Boolean(admitted.gateVerdict) ||
            (await this.engine.isCrisisKeyword(text, null, chatbot.id)),
        })
      : null;
    try {
      const history = await this.conversations.recentHistory(conversation.id);
      isFirstMessage = history.length <= 1;
      // CR1: the bubble is its own channel on the Costs screen; the turn stays the page's.
      decision = fixed
        ? { handledBy: fixed.handledBy, body: fixed.body }
        : await usageContext.with(
            {
              channel: ready.visitor.embed
                ? UsageChannel.BUBBLE
                : UsageChannel.BOT_PAGE,
              runKind: UsageKind.CUSTOMER_REPLY,
              // A signed-in person on an invite-only or organisation page (CR4: no seats; their
              // share or the pool is decided by the credits gate from who they are).
              audience:
                available.page.access === BotPageAccess.PUBLIC
                  ? 'customer'
                  : 'seat',
            },
            () =>
              this.engine.respond(
                {
                  // The page's own gate has already decided who may chat here; the bot's accessMode is
                  // WhatsApp's (and every other channel's) list, and the page must neither use nor widen it.
                  chatbot: { ...chatbot, accessMode: ChatbotAccessMode.ANYONE },
                  // FX2 M2: taken off the list after signing in: refused by the engine, after its
                  // crisis check.
                  ...(ready.removed ? { notOnList: true } : {}),
                  settings: botSettings,
                  text,
                  history,
                  isFirstMessage: history.length <= 1,
                  sender: {
                    externalId: ready.visitor.id,
                    label: `bot page visitor ${BotPageVisitorService.logTag(ready.visitor.id)}`,
                    email: ready.email,
                    // CR4: someone invited by phone (signed in by WhatsApp) has a share too.
                    phone: ready.phone ?? null,
                    userId: ready.eligibility.userId ?? null,
                    tenantId: ready.eligibility.tenantId ?? null,
                  },
                  channel: WEB_CHANNEL,
                  conversationId: conversation.id,
                  providerMessageId: inbound.id,
                  contactId: contact.id,
                  ...(tap ? { tap } : {}),
                  ...(admitted.gateVerdict
                    ? { gateVerdict: admitted.gateVerdict }
                    : {}),
                },
                live,
              ),
          );
    } catch (error) {
      await this.conversations.updateMessage(inbound.id, {
        status: WaMessageStatus.FAILED,
        errorMessage:
          error instanceof Error ? error.message : 'unknown failure',
      });
      throw error;
    }

    // A team member has this chat (chunk 11a): the engine didn't answer and nothing is stored as a
    // reply. The visitor's message stays for the team; their reply comes on the visitor stream.
    if (decision.held) {
      await this.conversations.updateMessage(inbound.id, {
        status: WaMessageStatus.SENT,
        handledBy: WaHandledBy.HELD,
      });
      await this.handover.afterDecision(chatbot, conversation.id, decision);
      return {
        reply: '',
        citations: [],
        messageId: inbound.id,
        conversationId: conversation.id,
        rateable: false,
        held: true,
      };
    }
    // Safety, Needs a person, and a second "I don't know" becoming the hand-over message.
    if (!fixed) {
      decision = await this.handover.afterDecision(
        chatbot,
        conversation.id,
        decision,
      );
    }

    // Stage 4: the conversation's first reply carries the fixed start notice. TF1 round 2 (Saathi):
    // not on the bot page or the widget, which show the notice and the disclaimer above the chat
    // all the time (`page.notice`, `page.disclaimer`); in the reply too, it appeared twice.
    if (isFirstMessage && !SHOWS_NOTICE_ABOVE_CHAT) {
      decision = {
        ...decision,
        body: withFirstMessageParts({
          body: decision.body,
          handledBy: decision.handledBy,
          bodyIsWelcome: decision.isWelcome,
          notice: startNotice({
            // TF1 P3: no "Reply STOP" in a web chat.
            disclaimer: withoutStopLine(botSettings.disclaimerText ?? ''),
            language: replyLanguageOf(text),
            organisation: chatbot.name,
            reviewed: Boolean(chatbot.reviewNoticeAt),
          }),
        }),
      };
    }

    // TF1 round 2 (Saathi B-2): the name they just gave is kept, and this reply says so, once.
    const nameNotice = await this.privacy?.nameNotice({
      chatbot,
      contactId: contact.id,
      decision,
      text,
    });
    if (nameNotice) {
      decision = {
        ...decision,
        body: `${decision.body}\n\n${nameNotice.notice}`,
      };
    }

    // Stage 5 (D7): with memory on, the one consent question follows the agent's own reply.
    // UX2 (§8): on the page it is its own small card, never stuck onto an answer, and only once
    // the person has written twice (their first question gets a plain answer).
    const written = (
      await this.conversations.recentHistory(conversation.id)
    ).filter((m) => m.role === 'user').length;
    const memoryInput = {
      chatbot,
      contactId: contact.id,
      decision,
      text,
      conversationId: conversation.id,
    };
    // A privacy service without `memoryLine` (an older mock) asks, as before.
    const memoryLine =
      written >= 2 && this.privacy
        ? typeof this.privacy.memoryLine === 'function'
          ? await this.privacy.memoryLine(memoryInput)
          : await this.privacy
              .consentQuestion(memoryInput)
              .then((q) => (q ? { text: q, asks: true } : null))
        : null;
    const consentQuestion = memoryLine?.text ?? null;

    const outbound = await this.conversations.appendMessage(conversation.id, {
      channel: ConversationChannel.WEB,
      direction: WaMessageDirection.OUTBOUND,
      role: ConversationMessageRole.ASSISTANT,
      text: decision.body,
      status: WaMessageStatus.SENT,
      handledBy: decision.handledBy,
      templateId: decision.templateId ?? null,
      citations: decision.citations ?? null,
      retrievalMeta: decision.retrievalMeta ?? null,
      language: decision.language ?? null,
      latencyMs: Date.now() - startedAt,
      agentRunId: decision.agent?.runId ?? null,
      agentRuntime: decision.agent?.runtime ?? null,
      inReplyToId: inbound.id,
    });
    await this.conversations.updateMessage(inbound.id, {
      status: WaMessageStatus.SENT,
      handledBy: decision.handledBy,
    });

    // Stage 5: two sources disagreed; the owner gets a question naming them (one row per message,
    // so the generic gap row below is then ignored).
    if (decision.conflict && this.answerConflict) {
      await this.answerConflict
        .recordConflict({
          conversationId: conversation.id,
          messageId: inbound.id,
          question: text,
          language: decision.language ?? null,
          result: decision.conflict,
        })
        .catch(() => undefined);
    }
    if (decision.unanswered) {
      await this.fileUnanswered(inbound.id, conversation.id, text, decision);
    }
    if (decision.alert) this.eventEmitter.emit('exception', decision.alert);
    // A "Bring in customers" assistant tells its owners about a new lead, once (chunk 20a-2).
    // Not awaited: the reply never waits on email.
    void this.leads.afterTurn(chatbot, conversation.id);
    // What the run asked to remember, and the chat's rolling summary (chunk 8a): after the reply
    // has gone out, decided from what was stored as sent. Not awaited: nobody waits for either.
    // CR1: both are this channel's calls for the Costs screen.
    usageContext.run(
      {
        channel: ready.visitor.embed
          ? UsageChannel.BUBBLE
          : UsageChannel.BOT_PAGE,
        runKind: UsageKind.CUSTOMER_REPLY,
        chatbotId: chatbot.id,
        creatorUserId: chatbot.createdBy ?? null,
        // Stage 6: the payer stamped on the turn (the chatbot's budget) pays for these too.
        payerAccountId: decision.payer?.accountId ?? null,
        endPersonId: decision.payer?.endPersonId ?? null,
      },
      () => {
        void this.memory?.afterTurn({
          chatbot,
          conversationId: conversation.id,
          runId: decision.agent?.runId,
          pending:
            decision.agent?.runtime === AgentRuntimeUsed.V2
              ? decision.agent.memory
              : undefined,
          repliedAt: Date.now(),
        });
        void this.summaries?.afterTurn(chatbot, conversation.id);
      },
    );
    if (isFailedRun(decision.agent)) {
      this.eventEmitter.emit(AGENT_FALLBACK_EVENT, {
        chatbot: { id: chatbot.id, name: chatbot.name },
        reason: decision.agent.fallbackReason,
      } satisfies AgentFallbackEvent);
    }

    // UX2 (§8): the consent question as its own message, after the reply.
    const consent = consentQuestion
      ? {
          messageId: (
            await this.conversations.appendMessage(conversation.id, {
              channel: ConversationChannel.WEB,
              direction: WaMessageDirection.OUTBOUND,
              role: ConversationMessageRole.ASSISTANT,
              text: consentQuestion,
              status: WaMessageStatus.SENT,
              handledBy: WaHandledBy.TEMPLATE,
              inReplyToId: inbound.id,
            })
          ).id,
          text: consentQuestion,
          // FX1 N27: a notice that memory is on is told, not asked: no Yes / No chips.
          ...(memoryLine?.asks
            ? CONSENT_BUTTONS[replyLanguageOf(text, decision.language)]
            : {}),
        }
      : null;

    const steps = doneSteps(decision);
    const confirmation = await this.confirmationFor(
      chatbot.id,
      contact.id,
      decision,
    );
    // BT1: chips and cards from what this run's tools did, never from the reply's words; none on
    // a crisis, blocked or fixed reply.
    const history = await this.conversations.recentHistory(conversation.id);
    const parts = await this.parts?.partsFor({
      chatbotId: chatbot.id,
      conversationId: conversation.id,
      contactId: contact.id,
      runId: decision.agent?.runId,
      // RX1 B7: never Devanagari buttons for a message typed in Latin letters. FX15 B-C6: a message
      // with no language of its own (a number, a name) keeps the chat's.
      language: buttonLanguageOf(
        languageSource(text, history),
        decision.language,
      ),
      suppressed:
        Boolean(fixed) ||
        decision.handledBy === WaHandledBy.CRISIS ||
        Boolean(decision.blocked) ||
        Boolean(decision.off),
      answered: decision.handledBy === WaHandledBy.RAG,
      ...(decision.sessionChoices
        ? { sessionChoices: decision.sessionChoices }
        : {}),
      starters: available.settings.suggestedQuestions ?? [],
      asked: history.filter((m) => m.role === 'user').map((m) => m.content),
      chatLanguage: messageLanguageOf(languageSource(text, history)),
    });
    // MM1: the library file the run chose, if this reply may carry one.
    const chosen = fixed
      ? null
      : await this.mediaDelivery?.forReply({
          chatbotId: chatbot.id,
          conversationId: conversation.id,
          contactId: contact.id,
          decision,
          question: text,
          channel: 'page',
        });
    const media = chosen ? await this.mediaDelivery!.publicView(chosen) : null;
    if (chosen) await this.mediaDelivery!.attachToMessage(outbound.id, chosen);
    // TF1 round 2 (Sahyog N-11): the card goes with the stored reply, so a reload shows it again.
    if (confirmation || (parts && Object.keys(parts).length) || media) {
      await this.conversations
        .updateMessage(outbound.id, {
          retrievalMeta: {
            ...(decision.retrievalMeta ?? {}),
            ...(confirmation || (parts && Object.keys(parts).length)
              ? {
                  [PAGE_CARD]: {
                    ...(confirmation ? { confirmation } : {}),
                    ...(parts && Object.keys(parts).length ? { parts } : {}),
                  },
                }
              : {}),
            ...(media
              ? { [PAGE_MEDIA]: { id: media.id, title: media.title } }
              : {}),
          },
        })
        .catch(() => undefined);
    }
    return {
      reply: decision.body,
      citations: publicCitations(decision.citations, {
        pages: careTeamCheck(chatbot.safetyPack, 'page.citation_pages'),
      }),
      messageId: outbound.id,
      conversationId: conversation.id,
      rateable: asksFeedback(chatbot.settings, 'web', {
        handledBy: decision.handledBy,
        sessionEnded: sessionEndedIn(decision.retrievalMeta),
      }),
      ...(decision.handledBy === WaHandledBy.CRISIS
        ? { crisis: true as const }
        : {}),
      ...(steps.length ? { steps } : {}),
      ...(confirmation ? { confirmation } : {}),
      ...(parts && Object.keys(parts).length ? { parts } : {}),
      ...(media ? { media } : {}),
      ...(decision.blocked === 'OUT_OF_CREDITS' ||
      decision.blocked === 'REMOVED_FROM_LIST'
        ? { blocked: decision.blocked }
        : {}),
      ...(nameNotice ? { name: nameNotice.name } : {}),
      ...(consent ? { consent } : {}),
    };
  }

  /**
   * The card under a reply that booked or changed something (chunk 6b): the record as stored and
   * as this person may see it, never the model's account of it. Nothing if it can't be read.
   */
  private async confirmationFor(
    chatbotId: string,
    contactId: string,
    decision: ChatbotDecision,
  ): Promise<PublicConfirmation | null> {
    const write = confirmedWrite(decision);
    if (!write || !this.listTools || !decision.agent) return null;
    try {
      const record = await this.listTools.confirmation(
        chatbotId,
        write.record_id,
        contactId,
        decision.agent.runId,
        write.kind as 'create' | 'update' | 'cancel',
      );
      if (!record) return null;
      return {
        action: write.kind as PublicConfirmation['action'],
        ...record,
      };
    } catch (error) {
      // The reply has gone out; a card that can't be read is left off, never an error.
      this.logger.warn(
        `Confirmation card unavailable: ${error instanceof Error ? error.name : 'error'}`,
      );
      return null;
    }
  }

  /**
   * "Was this helpful?" (chunk Q2a): the visitor's thumbs up or down on one of the answers in
   * their own conversation, or (Good Bots phase 5) on the reply that ended a guided session.
   * Rating again changes it. Crisis replies, templates and the consent gate can't be rated.
   * Nothing they wrote is logged. How a repeat is stored:
   * `answer-feedback.sql.ts`.
   */
  async feedback(
    slug: string,
    messageId: string,
    dto: BotPageFeedbackDto,
    req: Request,
  ): Promise<{ rating: 'up' | 'down' }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    await this.ipLimit(req, 'feedback', BOT_PAGE_IP_LIMITS.feedback.perHour);
    const contact = await this.contactOf(available, ready, false);
    const db = this.unansweredRepository.manager;
    const [message] = contact
      ? ((await db.query(
          `SELECT m.id, m.conversation_id, m.direction, m.handled_by, m.retrieval_meta
             FROM chatbot_messages m
             JOIN chatbot_conversations c ON c.id = m.conversation_id
            WHERE m.id = $1 AND c.chatbot_id = $2 AND c.contact_id = $3`,
          [messageId, available.chatbot.id, contact.id],
        )) as {
          id: string;
          conversation_id: string;
          direction: string;
          handled_by: string | null;
          retrieval_meta: Record<string, unknown> | null;
        }[])
      : [];
    if (!message || message.direction !== WaMessageDirection.OUTBOUND) {
      throw publicError(HttpStatus.NOT_FOUND, 'not_found');
    }
    // An answer, or (Good Bots phase 5) the reply that ended a guided session; never a crisis reply.
    if (
      !canBeRated({
        handledBy: message.handled_by ?? '',
        sessionEnded: sessionEndedIn(message.retrieval_meta),
      })
    ) {
      throw publicError(HttpStatus.CONFLICT, 'not_rateable');
    }
    const down = dto.rating === 'down';
    await db.query(FEEDBACK_UPSERT, [
      message.id,
      available.chatbot.id,
      message.conversation_id,
      dto.rating,
      down ? (dto.reason ?? null) : null,
      down ? dto.note?.trim().slice(0, 300) || null : null,
    ]);
    return { rating: dto.rating };
  }

  // ── a person (chunk 11a) ──────────────────────────────────────────────

  /**
   * "Talk to a person": the same hand-over as asking in words. The visitor is told the team has been
   * asked; a chat a team member already has just says so again.
   */
  async askForPerson(
    slug: string,
    req: Request,
  ): Promise<{ reply: string; messageId: string; conversationId: string }> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    const contact = (await this.contactOf(available, ready, true))!;
    const conversation = await this.openWithIntake(available, contact, ready);
    const reply = handoverMessage(
      handoverOf(available.botSettings),
      new Date(),
      'en',
      handoverContactOf(available.botSettings as never, available.chatbot.name),
    );
    const stored = await this.conversations.appendMessage(conversation.id, {
      channel: ConversationChannel.WEB,
      direction: WaMessageDirection.OUTBOUND,
      role: ConversationMessageRole.ASSISTANT,
      text: reply,
      status: WaMessageStatus.SENT,
      handledBy: WaHandledBy.HANDOVER,
    });
    await this.handover.markNeedsPerson(
      available.chatbot.id,
      conversation.id,
      'asked',
    );
    return { reply, messageId: stored.id, conversationId: conversation.id };
  }

  /**
   * The visitor's live stream (chunk 11a): who has the chat now (`hello`), then a team member's
   * replies and changes of hands as they happen. Their current chat only; none yet ends it at once.
   */
  async visitorStream(
    slug: string,
    req: Request,
    res: Response,
  ): Promise<void> {
    const available = await this.page(slug);
    const ready = await this.requireReady(available, req);
    const contact = await this.contactOf(available, ready, false);
    const current = contact
      ? await this.conversations.currentConversation(
          available.chatbot.id,
          contact.id,
          ConversationChannel.WEB,
          available.botSettings.conversationIdleMinutes,
        )
      : null;
    const sse = new SseWriter(res);
    const holder = current
      ? await this.conversations.holderOf(current.id)
      : null;
    sse.send('hello', {
      conversationId: current?.id ?? null,
      by: holder === null ? 'assistant' : 'person',
    });
    if (!current) return sse.end();
    const stop = await this.inboxEvents.listenVisitor(current.id, (event) => {
      const { type, ...data } = event;
      sse.send(type, data);
    });
    await new Promise<void>((resolve) =>
      sse.closed.signal.addEventListener('abort', () => resolve()),
    );
    stop();
    sse.end();
  }

  // ── the website widget (chunk 13) ─────────────────────────────────────

  /**
   * What the widget's loader needs to draw the bubble. Stage 7: the widget may load on any site
   * (chatting still needs sign-in), and every site it loads on is noted for the owner's "Sites it
   * has loaded on" list. `key` is the page's address or its legacy slug, so old embeds keep working.
   */
  async widgetConfig(
    key: string,
    origin: string | undefined,
    req: Request,
  ): Promise<WidgetConfig> {
    const available = await this.page(key);
    await this.ipLimit(req, 'widget', BOT_PAGE_IP_LIMITS.widget.perHour);
    if (!origin || !this.hostOk(available, origin)) {
      throw publicError(HttpStatus.FORBIDDEN, 'host_not_allowed');
    }
    if (new URL(origin).origin !== this.config.botPage.origin) {
      void this.widgetSites?.record(available.chatbot.id, origin);
    }
    const { settings } = available;
    return {
      position: settings.widget.position,
      label: settings.widget.label,
      autoOpenSeconds: settings.widget.autoOpenSeconds,
      showOnPhones: settings.widget.showOnPhones,
      // CP1: the bubble is the brand colour, or dark.
      accent:
        lookOf(settings).bubbleColour === 'ink'
          ? BUBBLE_INK
          : settings.branding.accentColour,
      logo: available.brandImages?.logo?.src ?? settings.branding.logoUrl,
      title: settings.branding.title,
      pageUrl: this.pages.link(available.page.publicId),
    };
  }

  /**
   * The `frame-ancestors` the embedded page should be served with, for CloudFront and Caddy to set
   * (LAUNCH-CHECKLIST). Stage 7: any site may frame it (the widget loads anywhere; chatting still
   * needs sign-in). The page must still exist, so an unknown key stays a 404.
   */
  async framePolicy(key: string): Promise<{ frameAncestors: string }> {
    const available = await this.page(key);
    // MD1 (P3): a care-team assistant's page is never framed on another site.
    if (careTeamCheck(available.chatbot.safetyPack, 'care.internal_only')) {
      return { frameAncestors: "frame-ancestors 'none'" };
    }
    return { frameAncestors: 'frame-ancestors *' };
  }

  // ── plumbing ──────────────────────────────────────────────────────────

  /**
   * In the website widget: the host page the frame reported (the browser's own ancestor origin or
   * referrer, never the loader's say-so), if it is one of the bot's allowed websites or Ally's own
   * page. Null outside the widget. Refused with 403 `host_not_allowed` otherwise.
   */
  private embedOf(
    available: AvailableBotPage,
    req: Request,
    dto: BotPageEmbedDto | undefined,
  ): BotPageVisitor['embed'] {
    if (!BotPageVisitorService.isEmbed(req)) return null;
    if (!dto?.host || !this.hostOk(available, dto.host)) {
      throw publicError(HttpStatus.FORBIDDEN, 'host_not_allowed');
    }
    const host = new URL(dto.host).origin;
    return { host, page: cleanPageUrl(dto.page, host) };
  }

  /**
   * Whether the widget may open on this host. Stage 7: any http(s) page. The stored
   * `allowedDomains` are kept but no longer consulted.
   */
  private hostOk(available: AvailableBotPage, host: string): boolean {
    // MD1 (P3): a care-team assistant has no website bubble, on any site.
    if (careTeamCheck(available.chatbot.safetyPack, 'care.internal_only'))
      return false;
    return widgetSiteHost(host) !== null;
  }

  /** The visitor behind the cookie, if they may use the page now; otherwise 401 or 403. */
  private async requireReady(
    available: AvailableBotPage,
    req: Request,
    // Stage 6: on a message, a verified visitor taken off the list gets the fixed notification
    // (with the crisis information) rather than an error screen. They proved the address
    // already, so this tells them nothing they did not know.
    {
      removedCode = 'not_allowed',
      allowRemoved = false,
    }: { removedCode?: PublicErrorCode; allowRemoved?: boolean } = {},
  ): Promise<ReadyVisitor> {
    const visitor = await this.visitors.read(req, available.chatbot.id);
    if (!visitor) throw publicError(HttpStatus.UNAUTHORIZED, 'start_again');
    // In the widget: the site it was opened on must still be allowed, so removing a website takes
    // effect at once, like removing a person.
    if (visitor.embed && !this.hostOk(available, visitor.embed.host)) {
      throw publicError(HttpStatus.FORBIDDEN, 'host_not_allowed');
    }
    if (available.page.access === BotPageAccess.PUBLIC) {
      return { visitor, email: null, eligibility: { eligible: true } };
    }
    if (!visitor.verifiedAt) {
      throw publicError(HttpStatus.UNAUTHORIZED, 'start_again');
    }
    const ready = await this.recheck(available, visitor);
    if (ready) return ready;
    if (allowRemoved) {
      const removed = await this.removedVisitor(available, visitor);
      if (removed) return removed;
    }
    throw publicError(HttpStatus.FORBIDDEN, removedCode);
  }

  /**
   * FX2 M2: a verified visitor who is no longer on the list, as `admit` passes them to the engine
   * (marked `removed`). Null when they never proved who they are here.
   */
  private async removedVisitor(
    available: AvailableBotPage,
    visitor: BotPageVisitor,
  ): Promise<ReadyVisitor | null> {
    const contact = await this.conversations.contactByIdentity(
      { chatbotId: available.chatbot.id },
      ConversationChannel.WEB,
      visitor.id,
    );
    if (!contact) return null;
    const identity = await this.conversations.identityOf(
      contact.id,
      ConversationChannel.EMAIL,
    );
    return {
      visitor,
      email: identity?.verified ? identity.externalId : null,
      eligibility: { eligible: false },
      removed: true,
    };
  }

  /**
   * Whether a verified visitor may still use an organisation or invite page: their email is still
   * invited, or still an active user of an allowed organisation. Checked on every request, so taking
   * someone off the list takes effect at once.
   */
  private async recheck(
    available: AvailableBotPage,
    visitor: BotPageVisitor,
  ): Promise<ReadyVisitor | null> {
    const contact = await this.conversations.contactByIdentity(
      { chatbotId: available.chatbot.id },
      ConversationChannel.WEB,
      visitor.id,
    );
    if (!contact) return null;
    const identity = await this.conversations.identityOf(
      contact.id,
      ConversationChannel.EMAIL,
    );
    if (!identity?.verified)
      return this.recheckPhone(available, visitor, contact.id);
    const eligibility = await this.pageAccess.eligibility(
      available.page,
      identity.externalId,
    );
    return eligibility.eligible
      ? { visitor, email: identity.externalId, eligibility }
      : this.recheckPhone(available, visitor, contact.id);
  }

  private async sessionFor(
    available: AvailableBotPage,
    ready: ReadyVisitor,
  ): Promise<PublicSession> {
    // Asked once per person when there are any questions, optional ones included; only the
    // required ones block a message (`admit`).
    let intakeDone = available.settings.prechat.length === 0;
    if (!intakeDone) {
      const contact = await this.contactOf(available, ready, false);
      intakeDone = Boolean(contact && (await this.latestIntake(contact.id)));
    }
    return {
      state: 'ready',
      intakeDone,
      signedInAs: ready.email
        ? maskEmail(ready.email)
        : ready.phone
          ? `•••• ${ready.phone.slice(-4)}`
          : null,
      ...(ready.phone ? { signedInName: ready.name ?? null } : {}),
      share: await this.shareOf(available, ready),
    };
  }

  /** CR4: the signed-in person's share, or null (never throws: the page must still open). */
  private async shareOf(
    available: AvailableBotPage,
    ready: ReadyVisitor,
  ): Promise<PublicSession['share']> {
    if (!this.ledger || (!ready.email && !ready.phone)) return null;
    try {
      const share = await this.ledger.shareFor(available.chatbot.id, {
        email: ready.email,
        phone: ready.phone ?? null,
      });
      return share
        ? { ...share, organisation: available.chatbot.name?.trim() || '' }
        : null;
    } catch {
      return null;
    }
  }

  private async contactOf(
    available: AvailableBotPage,
    ready: ReadyVisitor,
    create: boolean,
  ): Promise<ChatbotContact | null> {
    const scope = { chatbotId: available.chatbot.id };
    if (create) {
      return this.conversations.resolveContact(
        scope,
        ConversationChannel.WEB,
        ready.visitor.id,
      );
    }
    return this.conversations.contactByIdentity(
      scope,
      ConversationChannel.WEB,
      ready.visitor.id,
    );
  }

  /**
   * The open thread, or a new one. A new thread ("New chat", or the idle window passed) carries the
   * contact's latest pre-chat answers over, so the questions are asked once per person, not once
   * per thread.
   */
  private async openWithIntake(
    available: AvailableBotPage,
    contact: ChatbotContact,
    ready: ReadyVisitor,
  ): Promise<ChatbotConversation> {
    const conversation = await this.conversations.openConversation(
      available.chatbot.id,
      contact.id,
      ConversationChannel.WEB,
      { idleWindowMinutes: available.botSettings.conversationIdleMinutes },
    );
    const source = sourceOf(ready, conversation);
    if (source.source) {
      await this.conversations.setMetadata(conversation.id, source);
    }
    if (!conversation.metadata?.intake) {
      const previous = await this.latestIntake(contact.id);
      if (previous) {
        await this.conversations.setMetadata(conversation.id, {
          intake: previous,
        });
      }
    }
    return conversation;
  }

  private latestIntake(contactId: string): Promise<StoredIntake | null> {
    return this.conversations.latestMetadata(
      contactId,
      ConversationChannel.WEB,
      'intake',
    ) as Promise<StoredIntake | null>;
  }

  private async fileUnanswered(
    messageId: string,
    conversationId: string,
    question: string,
    decision: ChatbotDecision,
  ): Promise<void> {
    const gap = decision.unanswered!;
    try {
      await this.unansweredRepository
        .createQueryBuilder()
        .insert()
        .into(WaUnansweredQuestion)
        .values({
          messageId,
          conversationId,
          questionText: question,
          language: decision.language ?? null,
          reason: gap.reason,
          topSimilarity:
            gap.topSimilarity === null
              ? null
              : String(gap.topSimilarity.toFixed(4)),
          hitCount: gap.hitCount,
        })
        .orIgnore()
        .execute();
    } catch (error) {
      // The reply already went out; a bookkeeping row never fails it (as on WhatsApp).
      this.logger.error(
        `Could not record an unanswered bot page question: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * What a new chat offers to do (the start cards): the owner's choice, or the automatic cards
   * from the lists and files this page's runs can use. A failure offers none.
   */
  async startCards(available: AvailableBotPage): Promise<PageStartCards> {
    if (!this.startCardsService) return { cards: [], person: true };
    return this.startCardsService.forPage(
      available.chatbot,
      available.settings.brand?.startCards ?? null,
    );
  }

  // ── WA-C §4: signing in by WhatsApp ───────────────────────────────────

  /** What the page offers on WhatsApp: signing in (invite pages listing phones), and a chat link. */
  async whatsappOptions(
    available: AvailableBotPage,
  ): Promise<PublicBotPage['whatsapp']> {
    const signIn =
      available.page.access === BotPageAccess.INVITE &&
      !!this.waSignIn?.enabled() &&
      (await this.waSignIn.hasPhones(available.chatbot.id));
    const chatLink = await this.chatOnWhatsAppLink(available.chatbot.id);
    return signIn || chatLink ? { signIn, chatLink } : undefined;
  }

  /**
   * "Continue with WhatsApp": a code for this browser and the wa.me link to send it from. The same
   * answer for any page that offers it; whether the number is listed is decided on WhatsApp.
   */
  async waStart(
    slug: string,
    req: Request,
    res: Response,
  ): Promise<{ link: string; code: string; expiresInSeconds: number }> {
    const available = await this.page(slug);
    await this.ipLimit(req, 'wa_start', BOT_PAGE_IP_LIMITS.waStart.perHour);
    const options = await this.whatsappOptions(available);
    if (!options?.signIn || !this.waSignIn) {
      throw publicError(HttpStatus.FORBIDDEN, 'not_allowed');
    }
    let visitor = await this.visitors.read(req, available.chatbot.id);
    if (!visitor) visitor = this.visitors.newVisitor(available.chatbot.id);
    const issued = await this.issueVisitor(available, res, {
      ...visitor,
      verifiedAt: null,
    });
    const started = await this.waSignIn.start(available.chatbot.id, issued.id);
    if (started === 'too_many') {
      throw publicError(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', {
        retryAfterSeconds: 900,
      });
    }
    return started;
  }

  /** The page's poll while it waits for the WhatsApp message: signed in, or still waiting. */
  async waStatus(
    slug: string,
    req: Request,
    res: Response,
  ): Promise<PublicSession | { state: 'waiting' }> {
    const available = await this.page(slug);
    await this.ipLimit(req, 'wa_poll', BOT_PAGE_IP_LIMITS.waPoll.perHour);
    const visitor = await this.visitors.read(req, available.chatbot.id);
    if (!visitor) throw publicError(HttpStatus.UNAUTHORIZED, 'start_again');
    return (
      (await this.collectWhatsApp(available, visitor, res, req)) ?? {
        state: 'waiting',
      }
    );
  }

  /** Signs this browser in when WhatsApp has proven its number (rules 3, 4 and 9). */
  private async collectWhatsApp(
    available: AvailableBotPage,
    visitor: BotPageVisitor,
    res: Response,
    req: Request,
  ): Promise<PublicSession | null> {
    if (available.page.access !== BotPageAccess.INVITE || !this.waSignIn)
      return null;
    const done = await this.waSignIn.collect(visitor.id, available.chatbot.id);
    if (!done) return null;
    const issued = await this.issueVisitor(available, res, {
      ...visitor,
      verifiedAt: new Date(),
    });
    const ready = await this.recheck(available, issued);
    if (!ready) return null;
    this.logger.info(
      `Bot page ${available.page.slug}: visitor ${BotPageVisitorService.logTag(visitor.id)} signed in by WhatsApp (•••• ${done.phone.slice(-4)})`,
    );
    return withToken(req, issued, await this.sessionFor(available, ready));
  }

  /** A browser signed in by WhatsApp stays in while its number is on the list (rule 10). */
  private async recheckPhone(
    available: AvailableBotPage,
    visitor: BotPageVisitor,
    contactId: string,
  ): Promise<ReadyVisitor | null> {
    if (available.page.access !== BotPageAccess.INVITE || !this.waSignIn)
      return null;
    const identity = await this.conversations.identityOf(
      contactId,
      ConversationChannel.WHATSAPP,
    );
    if (!identity?.verified) return null;
    const listed = await this.waSignIn.listed(
      available.chatbot.id,
      identity.externalId,
    );
    if (!listed) return null;
    return {
      visitor,
      email: null,
      eligibility: { eligible: true },
      phone: identity.externalId,
      name: listed.label?.split(/\s+/)[0] ?? null,
    };
  }

  /** wa.me for the assistant's own WhatsApp number, when it has one. */
  private async chatOnWhatsAppLink(chatbotId: string): Promise<string | null> {
    try {
      const rows: { display_phone_number: string | null }[] =
        await this.unansweredRepository.manager.query(
          `SELECT n.display_phone_number
             FROM connectors c
             JOIN wa_business_numbers n ON n.connector_id = c.id AND n."deletedAt" IS NULL
            WHERE c.chatbot_id = $1 AND c.type = 'whatsapp' AND c."deletedAt" IS NULL
            ORDER BY c."createdAt" LIMIT 1`,
          [chatbotId],
        );
      const digits = (rows[0]?.display_phone_number ?? '').replace(/\D/g, '');
      return digits.length >= 10 ? `https://wa.me/${digits}` : null;
    } catch {
      return null;
    }
  }

  private async ipLimit(
    req: Request,
    route: string,
    perHour: number,
  ): Promise<void> {
    const refusal = await this.ipRefusal(req, route, perHour);
    if (refusal) throw refusal;
  }

  /** The IP limit's refusal for this route, or null. `ipLimit` throws it. */
  private async ipRefusal(
    req: Request,
    route: string,
    perHour: number,
  ): Promise<HttpException | null> {
    const ip = req.ip || 'unknown';
    const tag = createHmac(
      'sha256',
      this.config.jwt.accessToken.secret || 'bot-page',
    )
      .update(`bot-page-ip:${ip}`)
      .digest('hex')
      .slice(0, 32);
    const result = await this.limits.hourly(`ip:${route}:${tag}`, perHour);
    return result.allowed
      ? null
      : publicError(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', {
          retryAfterSeconds: result.retryAfterSeconds,
        });
  }
}

/** The widget's token in the session answer, only when its cookie check failed and it asked. */
function withToken(
  req: Request,
  issued: IssuedVisitor,
  session: PublicSession,
): PublicSession {
  return issued.embed && req.headers[EMBED_TOKEN_HEADER] === '1'
    ? { ...session, visitorToken: issued.token }
    : session;
}

/** A chat started in the website widget is marked so the inbox can show "Website" (chunk 13). */
function sourceOf(
  ready: ReadyVisitor,
  conversation: ChatbotConversation,
): { source?: { kind: 'widget'; host: string; page: string | null } } {
  const embed = ready.visitor.embed;
  if (!embed || conversation.metadata?.source) return {};
  return { source: { kind: 'widget', host: embed.host, page: embed.page } };
}

/** Sources a visitor may see: the document's title and its public link, once each. */
export function publicCitations(
  citations: Record<string, unknown>[] | null | undefined,
  { pages: withPages = false }: { pages?: boolean } = {},
): PublicCitation[] {
  const seen = new Set<string>();
  const out: PublicCitation[] = [];
  for (const citation of citations ?? []) {
    // A list record (chunk 6) reads "Slots · Thu 13 Nov, 11:15": the list, then the record.
    const name = String(citation.document_title ?? citation.title ?? '').trim();
    // TF1 round 2: the setup's own working documents are never a source (as on WhatsApp).
    if (INTERNAL_TITLES.test(name)) continue;
    const section = String(citation.section_path ?? '').trim();
    const title =
      citation.record_id && name && section ? `${name} · ${section}` : name;
    const pages = withPages ? pagesOf(citation) : '';
    const key = pages ? `${title}\u0000${pages}` : title;
    if (!title || seen.has(key)) continue;
    seen.add(key);
    const url = String(citation.source_url ?? '');
    out.push({
      title,
      url: /^https?:\/\//.test(url) ? url : null,
      ...(pages ? { pages } : {}),
    });
  }
  return out;
}

/** MD1 (P6): a citation's page, as WhatsApp writes it ("p. 4", "pp. 4-5"); empty without one. */
function pagesOf(citation: Record<string, unknown>): string {
  const from = Number(citation.page_from ?? 0);
  const to = Number(citation.page_to ?? 0);
  if (!Number.isInteger(from) || from < 1) return '';
  return to && to !== from ? `pp. ${from}-${to}` : `p. ${from}`;
}

function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
}

/** UX2 stop 2: a helpline is an assistant on the Mental health safety pack. */
export function isHelplinePack(pack: string | null | undefined): boolean {
  return packHasCheck(pack, 'page.helpline');
}

/**
 * UX2 (§8): the page's words (sign-in, buttons) in the assistant's language. When the owner left
 * it on "auto", a Hindi-first assistant, or one that doesn't speak English, uses Hindi; otherwise
 * the visitor's browser still decides. An explicit choice always wins.
 */
export function pageLanguageOf<L extends string>(
  language: L,
  chatbot: LanguageChatbot,
): L | 'hi' {
  if (language !== 'auto') return language;
  const bases = enabledLanguagesOf(chatbot as never).map(
    (l) => l.trim().toLowerCase().split('-')[0],
  );
  if (bases[0] === 'hi' || (bases.includes('hi') && !bases.includes('en'))) {
    return 'hi';
  }
  return language;
}

/**
 * The page's welcome line: the owner's own, or else the assistant's greeting, so a new chat never
 * opens on an empty screen. Both are the owner's words; nothing is invented here.
 */
function welcomeOf(
  welcome: string | null | undefined,
  chatbot: { persona?: { greeting?: string | null } | null },
): string {
  return welcome?.trim() || chatbot.persona?.greeting?.trim() || '';
}

/** The card and parts a stored reply showed (N-11), or nothing. */
function pageCardOf(
  meta: Record<string, unknown> | null | undefined,
): Pick<PublicMessage, 'confirmation' | 'parts'> {
  const card = meta?.[PAGE_CARD] as
    | { confirmation?: PublicConfirmation; parts?: ReplyParts }
    | undefined;
  if (!card || typeof card !== 'object') return {};
  return {
    ...(card.confirmation ? { confirmation: card.confirmation } : {}),
    ...(card.parts ? { parts: card.parts } : {}),
  };
}
