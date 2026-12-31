import {
  splitReply,
  splitsOnWhatsApp,
} from '../../chatbot/reply-style/reply-style';
import { MediaDeliveryService } from '../../chatbot/media/media-delivery.service';
import type { SendableMedia } from '../../chatbot/media/media-library.service';
import { MEDIA_NOT_SENT } from '../../chatbot/media/media-copy';
import { usageContext } from 'src/billing/context/usage-context';
import { SessionCheckInService } from '../outbound/uses/session-check-in.service';
import { FollowUpsService } from '../outbound/uses/follow-ups.service';
import { ConsentLedgerService } from '../outbound/contacts/consent-ledger.service';
import {
  OUTBOUND_PAYLOAD_PREFIX,
  OutboundActionsService,
} from '../outbound/uses/outbound-actions.service';
import {
  CANCEL_PHRASES,
  OPT_IN_PHRASES,
  OPT_OUT_PHRASES,
} from '../outbound/wa-b-copy';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { Injectable, Inject, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { IsNull, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { NotificationErrorType } from 'src/notification/type/notification.error.type';
import { WaContact } from '../entity/wa-contact.entity';
import { WaConversation } from '../entity/wa-conversation.entity';
import { WaMessage } from '../entity/wa-message.entity';
import { WaUnansweredQuestion } from '../entity/wa-unanswered-question.entity';
import {
  WaConsentStatus,
  WaHandledBy,
  WaMessageDirection,
  WaMessageStatus,
  WaTemplateKind,
  WaUnansweredReason,
} from '../enum/whatsapp.enum';
import { InboundWhatsAppMessage } from '../type/whatsapp-provider.interface';
import {
  WaNumberCredentials,
  WHATSAPP_PROVIDER,
  WhatsAppInteractive,
  WhatsAppProvider,
} from '../type/whatsapp-provider.interface';
import { ActionsService } from 'src/chatbot/actions/actions.service';
import { ActionPartsService } from 'src/chatbot/actions/action-parts.service';
import { whatsappReplyFor } from 'src/chatbot/actions/whatsapp-parts';
import {
  asksFeedback,
  sessionEndedIn,
} from 'src/chatbot/feedback/feedback-asks';
import { WhatsAppBotSettings } from '../type/whatsapp-settings.type';
import {
  ResolvedWaNumber,
  WhatsAppBusinessNumberService,
} from './whatsapp-business-number.service';
import { WhatsAppIdentityService } from './whatsapp-identity.service';
import { WaMediaService } from './wa-media.service';
import { TEAM_BUTTON_PREFIX } from '../media/wa-attachment';
import { markdownToWhatsApp } from '../util/markdown-to-whatsapp';
import { lastFourOf, waAddressOf } from '../util/wa-address';
import { WhatsAppRateLimitService } from './whatsapp-rate-limit.service';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';
import { ChatbotReplyService } from 'src/chatbot/service/chatbot-reply.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { isFailedRun } from 'src/chatbot/engine/agent-runtime';
import {
  AGENT_FALLBACK_EVENT,
  type AgentFallbackEvent,
} from 'src/chatbot/type/agent-runtime.event';
import type {
  AgentRunRef,
  ChatbotDecision,
  GateVerdict,
} from 'src/chatbot/engine/chatbot-engine.types';
import {
  AgentRuntimeUsed,
  ChatbotAccessMode,
  ChatbotStatus,
} from 'src/chatbot/enum/chatbot.enum';
import { MemoryService } from 'src/chatbot/memory/memory.service';
import { SummaryService } from 'src/chatbot/memory/summary.service';
import { ChatbotEngineService } from 'src/chatbot/engine/chatbot-engine.service';
import { HandoverService } from 'src/chatbot/handover/handover.service';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import { ConnectorService } from 'src/chatbot/service/connector.service';
import { withFirstMessageParts } from 'src/chatbot/engine/first-reply';
import { startNotice } from 'src/chatbot/safety/chat-notice';
import { offReasonOf } from 'src/chatbot/safety/off-message';
import {
  isMarathi,
  replyLanguageOf,
  type ReplyLanguage,
} from 'src/chatbot/engine/reply-language';
import { followUpLanguageOf } from 'src/chatbot/follow-ups/follow-ups';
import { SessionService } from 'src/chatbot/sessions/session.service';
import {
  choicesOf,
  type SessionScript,
  type SessionStep,
} from 'src/chatbot/sessions/session-script';
import {
  sessionResumedLine,
  sessionStoppedLine,
} from 'src/chatbot/sessions/session-texts';
import { accessModeFor } from 'src/chatbot/service/chatbot-audience.service';
import { withNotSeenLead } from '../wa-a-copy';
import { MAX_HISTORY_MESSAGES } from 'src/chatbot/engine/knowledge-request';
import { WaSharedStoreWriter } from '../shared-store/wa-shared-store.writer';
import { ChatPrivacyService } from 'src/chatbot/privacy/chat-privacy.service';
import { AnswerConflictService } from 'src/chatbot/knowledge/answer-conflict.service';
import { CampaignContextService } from '../campaigns/campaign-context.service';
import { WaSignInInboundService } from '../sign-in/wa-sign-in-inbound.service';

/** Stage 6: the blocked states' fixed notification, at most once a day per number per chatbot. */
const BLOCKED_NOTICE_TTL_SECONDS = 86_400;

/**
 * Opt-out / opt-in words, recognised in code regardless of what templates exist.
 *
 * Hard-coded rather than left to a template because opting out is a compliance obligation, and it
 * must keep working even if an admin deletes or breaks the consent template.
 */
const OPT_OUT_WORDS = new Set(['stop', 'unsubscribe', 'cancel', 'quit']);
const OPT_IN_WORDS = new Set(['start', 'subscribe', 'resume']);
/** WA-B §2: STOP and START in Hindi and Hinglish too (whole-message phrases, `wa-b-copy.ts`). */
const OPT_OUT_ANY = new Set([
  ...OPT_OUT_WORDS,
  ...Object.values(OPT_OUT_PHRASES).flat(),
  ...CANCEL_PHRASES,
]);
/** WA-B: typed "cancel": a booking's Cancel when they have one, else STOP (`CANCEL_PHRASES`). */
const CANCEL_ANY = new Set(CANCEL_PHRASES);
const OPT_IN_ANY = new Set([
  ...OPT_IN_WORDS,
  ...Object.values(OPT_IN_PHRASES).flat(),
]);

/**
 * Send-retry budget for `reply()`.
 *
 * TWO attempts, not three, and the number is derived rather than picked. The inbound consumer's SQS
 * visibility window is 60s; retrieval before the send may already have spent up to ~25s; the
 * provider's own HTTP timeout is 15s. Two attempts plus one 500ms pause is ~30.5s of send worst
 * case, which fits alongside retrieval with room to spare. A third would not.
 *
 * A retry here is safe from the double-reply hazard the class invariant guards against: the retry
 * happens INSIDE one `reply()` call against one already-persisted outbound row, so it cannot produce
 * a second row, and nothing is rethrown, so SQS is never asked to redeliver.
 */
const SEND_MAX_ATTEMPTS = 2;
const SEND_RETRY_DELAY_MS = 500;
/**
 * Only retry a failure that came back FAST. A send that burned most of the provider's 15s timeout
 * indicates a provider under strain, and a second full-length attempt would risk the visibility
 * window to buy very little. The failures a retry genuinely fixes — connection reset, a 502 from
 * Meta's edge, a DNS blip — return in well under a second.
 */
const SEND_RETRY_MAX_ATTEMPT_MS = 5_000;

/**
 * Is a provider send failure worth another attempt?
 *
 * Anything Meta answered with a 4xx is terminal: an invalid number, a closed 24-hour
 * customer-service window and a rejected template are all refused identically on a second try, and
 * retrying spends the visibility budget to reach the same conclusion. A 5xx, a timeout, or no
 * response at all is transient.
 */
function isRetryableSendFailure(error: unknown): boolean {
  const status = (
    error as { response?: { status?: number }; status?: number } | undefined
  )?.response?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    // 429 is the exception among 4xx — it explicitly means "later", not "never".
    return status === 429;
  }
  return true;
}

/**
 * Processes one inbound WhatsApp message end to end — the WhatsApp connector's half. Which reply
 * to give is the chatbot engine's decision (ChatbotEngineService); everything that is about
 * WhatsApp itself happens here, around it.
 *
 * The ORDER of the steps below is the design. Each one exists because of a specific way the pipeline
 * would otherwise misbehave, and moving any of them breaks that guarantee:
 *
 *   0. bot           — the chatbot the number's connector is bound to; none, no reply.
 *   1. dedupe        — first write, always. SQS is at-least-once AND Meta retries independently.
 *   2. kill switch   — before anything costs money: the platform switch, and the bot being live.
 *   3. contact       — resolves consent and block state.
 *   4. rate limit    — after dedupe, so a redelivery never consumes budget.
 *   5. consent gate  — before the LLM, so a first-time worker sees the disclaimer.
 *   6. identity      — who is asking, for the bot's "who can chat" list and per-organisation
 *                      knowledge.
 *   7. decide        — the engine: keyword replies first (so a crisis reply never depends on a
 *                      model call), then the access gate (a refusal runs only the free keyword
 *                      crisis check, R1), then the answer, concurrent with the crisis classifier.
 *   8. send          — persisted as `queued` BEFORE the send, so a crash is visible.
 *
 * THE ONE INVARIANT: this service throws only BEFORE it has sent anything. After a send it records
 * the failure and returns normally. Throwing after a send guarantees an SQS redelivery that answers
 * the same worker twice, which is the worst failure this pipeline has.
 */
/** WA-A §4: how often "typing…" is re-sent on a long turn (Meta's bubble lasts about 25 s). */
export const TYPING_REFRESH_MS = 20_000;
/** WA-A §4: no bubble is kept up longer than this, whatever happens to the turn. */
export const TYPING_MAX_MS = 60_000;

/** Good Bots phase 5: the pause between a split reply's messages, so they arrive in order. */
export const SPLIT_REPLY_PAUSE_MS = 1000;

@Injectable()
export class WhatsAppInboundService {
  private readonly logger = LoggerService.getInstance(
    WhatsAppInboundService.name,
  );

  constructor(
    @InjectRepository(WaContact)
    private readonly contactRepository: Repository<WaContact>,
    @InjectRepository(WaConversation)
    private readonly conversationRepository: Repository<WaConversation>,
    @InjectRepository(WaMessage)
    private readonly messageRepository: Repository<WaMessage>,
    @InjectRepository(WaUnansweredQuestion)
    private readonly unansweredRepository: Repository<WaUnansweredQuestion>,
    @Inject(WHATSAPP_PROVIDER)
    private readonly provider: WhatsAppProvider,
    private readonly settingsService: ChatbotSettingsService,
    private readonly templateService: ChatbotReplyService,
    private readonly rateLimitService: WhatsAppRateLimitService,
    private readonly identityService: WhatsAppIdentityService,
    private readonly numberService: WhatsAppBusinessNumberService,
    private readonly connectorService: ConnectorService,
    private readonly engine: ChatbotEngineService,
    @InjectRepository(Chatbot)
    private readonly chatbotRepository: Repository<Chatbot>,
    private readonly eventEmitter: EventEmitter2,
    /**
     * The shared conversation store's dual-write (chunk 12). Optional so a module built without it
     * — every spec that predates it — behaves exactly as before.
     */
    @Optional() private readonly sharedStore?: WaSharedStoreWriter,
    /**
     * The inbox (chunk 11a): who holds a chat, and what happens after each decision. Optional for
     * the same reason: without them no chat is held and nothing changes.
     */
    @Optional() private readonly handover?: HandoverService,
    @Optional() private readonly conversations?: ConversationService,
    /** Memory, light (chunk 8a): applied after the reply's copy reaches the shared store. */
    @Optional() private readonly memory?: MemoryService,
    @Optional() private readonly summaries?: SummaryService,
    /** Stage 5: erase in chat and memory consent; conflicts stored as owner questions. */
    @Optional() private readonly privacy?: ChatPrivacyService,
    @Optional() private readonly answerConflict?: AnswerConflictService,
    // BT1: taps (list rows, reply buttons, typed numbers) and a reply's chips and cards.
    @Optional() private readonly actions?: ActionsService,
    // MM1: a reply's library file. Optional so older wiring still builds the service.
    @Optional() private readonly mediaDelivery?: MediaDeliveryService,
    @Optional() private readonly parts?: ActionPartsService,
    // WA-A: voice notes, images and documents. Optional for the specs: without it, as before.
    @Optional() private readonly media?: WaMediaService,
    // WA-B §2: STOP and START recorded in the opt-in ledger.
    @Optional() private readonly consentLedger?: ConsentLedgerService,
    // WA-B §4: a reminder's Confirm, Change and Cancel.
    @Optional() private readonly outboundActions?: OutboundActionsService,
    // WA-C §3: a reply within 7 days of a campaign message gets the campaign as context.
    @Optional() private readonly campaignContext?: CampaignContextService,
    // WA-C §4: "Verify my number · CODE" on Ally's verification number, before anything else.
    @Optional() private readonly waSignIn?: WaSignInInboundService,
    // SS1 S10: a guided session's one check-in, when the person said yes.
    @Optional() private readonly sessionCheckIns?: SessionCheckInService,
    // Good Bots phase 1: STOP part-way through a session offers START to carry on.
    @Optional() private readonly sessions?: SessionService,
    // Good Bots phase 5: the Follow-ups lever's check-ins, queued when a session ends.
    @Optional() private readonly followUps?: FollowUpsService,
  ) {}

  async handle(inbound: InboundWhatsAppMessage): Promise<void> {
    // ── WA-C §4. A chat-page sign-in, handled before the bot, dedupe or any record of it ──
    if (this.waSignIn && (await this.waSignIn.intercept(inbound))) return;

    // ── 0. Bot ─────────────────────────────────────────────────────────────
    const resolved = await this.resolveBot(inbound);
    if (!resolved) return;
    const { number, chatbot } = resolved;
    const settings = await this.settingsService.getForChatbot(chatbot);

    // ── 1. Dedupe ──────────────────────────────────────────────────────────
    // First statement, unconditionally. ON CONFLICT DO NOTHING against the unique index on
    // provider_message_id is the only reliable guard: SQS may redeliver and Meta may retry, and the
    // two are independent, so no in-memory or lock-based scheme covers both.
    const inserted = await this.messageRepository
      .createQueryBuilder()
      .insert()
      .into(WaMessage)
      .values({
        // A placeholder conversation is impossible before we know the contact, so the row is
        // inserted with the ids filled in immediately afterwards. The INSERT exists to claim the
        // provider id, which is the part that must be atomic.
        conversationId: '00000000-0000-0000-0000-000000000000',
        contactId: '00000000-0000-0000-0000-000000000000',
        direction: WaMessageDirection.INBOUND,
        providerMessageId: inbound.providerMessageId,
        body: inbound.text,
        status: WaMessageStatus.RECEIVED,
      })
      .orIgnore()
      .returning('id')
      .execute();

    const inboundId: string | undefined = inserted.raw?.[0]?.id;
    if (!inboundId) {
      this.logger.info(
        `Skipping already-handled message ${inbound.providerMessageId}`,
      );
      return;
    }

    const startedAt = Date.now();

    try {
      // ── 2. Kill switch ───────────────────────────────────────────────────
      if (!settings.enabled) {
        await this.discard(inboundId, 'the bot is disabled');
        return;
      }
      // Stage 4: a paused or archived chatbot still answers, with its off message and the crisis
      // information (the engine decides it, no model call); only a draft stays silent.
      if (chatbot.status !== ChatbotStatus.LIVE && !offReasonOf(chatbot)) {
        await this.discard(inboundId, `the chatbot is ${chatbot.status}`);
        return;
      }

      // ── 3. Contact ───────────────────────────────────────────────────────
      const contact = await this.resolveContact(inbound, number.id);
      const conversation = await this.resolveConversation(
        contact,
        settings,
        chatbot.id,
        number.connectorId,
      );
      await this.messageRepository.update(
        { id: inboundId },
        {
          contactId: contact.id,
          conversationId: conversation.id,
          status: WaMessageStatus.PROCESSING,
        },
      );
      // Copied to the shared store in the background. Awaited only when history is read from
      // there, and then for a capped time (see recentHistory).
      const sharedCopy = this.sharedStore?.mirrorInbound(settings, inboundId);

      if (contact.blockedAt) {
        // Silently. Telling an abuser precisely when they were blocked mostly teaches them to
        // switch numbers.
        // TODO(SF1): a blocked contact's crisis message still gets no reply here (FX2 Stop 1,
        // choice 3), but SF1 adds a flag and a team alert for it. Unchanged in FX2.
        await this.discard(inboundId, 'ABUSE_BLOCKED: the contact is blocked');
        return;
      }

      // WA-A §1–2: a voice note is downloaded, kept and transcribed, and its transcript answered
      // like a typed message from here on (consent, the crisis check first, then the agent); an
      // image or document is kept for the team and answered from its caption, or with the fixed
      // "can't read files yet". A failed transcription gets the fixed "please type it" line.
      // FX1 N8: a photo or file came with these words; the reply says it wasn't seen.
      let unseen: 'photo' | 'file' | undefined;
      if (inbound.media && this.media) {
        // A reply always follows (the transcript's answer, or a fixed line): dots while it's heard.
        if (settings.showTyping !== false) {
          void this.provider
            .showTypingIndicator?.(inbound.providerMessageId, number.creds)
            ?.catch(() => undefined);
        }
        const outcome = await this.media.receive({
          inbound,
          inboundId,
          chatbotId: chatbot.id,
          creatorUserId: chatbot.createdBy ?? null,
          conversationId: conversation.id,
          creds: number.creds ?? null,
          locale: contact.locale,
          // Their earlier words in this chat set the language of a fixed line (TEXTS-WA-A 1a/1b).
          earlier: (await this.recentHistory(conversation.id).catch(() => []))
            .filter((turn) => turn.role === 'user')
            .map((turn) => turn.content)
            .join(' '),
          copied: sharedCopy,
        });
        if (outcome?.kind === 'reply') {
          await this.reply(
            contact,
            conversation,
            inboundId,
            outcome.body,
            outcome.handledBy,
            startedAt,
          );
          return;
        }
        if (outcome?.kind === 'text') {
          inbound = { ...inbound, text: outcome.text };
          unseen = outcome.unseen;
          // The words go on the message, so history and the Inbox read them as said.
          await this.messageRepository.update(
            { id: inboundId },
            { body: outcome.text },
          );
          void this.sharedStore?.sync([inboundId], inboundId);
        }
      }

      // Media has no text to answer, and this check comes before the rate limit so a worker sending
      // a photo is told why rather than being counted against their budget.
      if (inbound.isUnsupportedMedia || !inbound.text.trim()) {
        await this.reply(
          contact,
          conversation,
          inboundId,
          settings.unsupportedMediaText,
          WaHandledBy.UNSUPPORTED_MEDIA,
          startedAt,
        );
        return;
      }

      // WA-A §3: a tap on a button a team member added is their words (its title), not a BT1 tap.
      const teamTap = Boolean(inbound.actionId?.startsWith(TEAM_BUTTON_PREFIX));
      if (teamTap) inbound = { ...inbound, actionId: undefined };

      // ── 4. Rate limit ────────────────────────────────────────────────────
      // FX21 H1 (TA-1): over the limit, the full crisis check runs before the message may be
      // refused; a crisis goes on to the engine with its verdict. Before, nothing was checked.
      const rate = await this.handleRateLimit(
        number,
        contact,
        conversation,
        inboundId,
        settings,
        startedAt,
        () =>
          this.crisisAtGate(chatbot, settings, contact, conversation, {
            text: inbound.text,
            sharedCopy,
          }),
      );
      if (rate.limited) return;
      const gateVerdict = rate.gateVerdict;

      // ── 5a. A typed "cancel" (WA-B) ──────────────────────────────────────
      // With a booking coming up, or a reminder or confirmation about one in the last 48 hours, it
      // cancels that booking the way the reminder's Cancel button does: a BT1 Cancel token, so the
      // card asks first. Otherwise it falls through to STOP below. Never for an opted-out number.
      let sharedContactId: string | null | undefined;
      if (
        this.outboundActions &&
        !inbound.actionId &&
        !teamTap &&
        contact.consentStatus !== WaConsentStatus.OPTED_OUT &&
        CANCEL_ANY.has(ChatbotReplyService.normalise(inbound.text))
      ) {
        sharedContactId =
          (await this.sharedStore?.contactIdFor(
            settings,
            contact,
            chatbot.id,
          )) ?? null;
        const token = await this.outboundActions
          .typedCancel({
            chatbotId: chatbot.id,
            conversationId: conversation.id,
            contactId: sharedContactId,
            language: replyLanguageOf(
              inbound.text,
              conversation.lastLanguage ?? contact.locale,
            ),
          })
          .catch(() => null);
        if (token) inbound = { ...inbound, actionId: token };
      }

      // ── 5. Consent / opt-out ─────────────────────────────────────────────
      const consentHandled = await this.handleConsent(
        contact,
        conversation,
        inboundId,
        // BT1: a tapped button's title ("Cancel") is never STOP; an opted-out number's tap is
        // still dropped. WA-A: nor is a tap on a team member's button.
        inbound.actionId || teamTap ? '' : inbound.text,
        settings,
        startedAt,
        chatbot.id,
        chatbot,
      );
      if (consentHandled) return;

      // The shared store's contact (chunk 3b): the run token, erase and memory consent key on it.
      sharedContactId ??=
        (await this.sharedStore?.contactIdFor(settings, contact, chatbot.id)) ??
        null;
      // TF1 B5: a WhatsApp contact with no name takes their WhatsApp profile name; a name they give
      // in the chat (a booking's, or memory's) replaces it later (WA-A §0b: marked as the profile's,
      // so `nameNow` and memory may replace it; the profile never replaces a name they gave).
      if (sharedContactId && inbound.profileName?.trim()) {
        await this.chatbotRepository.manager
          ?.query(
            `UPDATE chatbot_contacts
                SET display_name = $2, display_name_source = 'whatsapp_profile', "updatedAt" = now()
              WHERE id = $1 AND (display_name IS NULL OR btrim(display_name) = '')
                AND name_forgotten_at IS NULL`,
            [sharedContactId, inbound.profileName.trim().slice(0, 120)],
          )
          .catch(() => undefined);
      }

      // ── 5b. Erase in chat and the consent answer (stage 5) ───────────────
      // After STOP/START, and after the free crisis keyword check: a crisis message is never read
      // as an erase request or a consent answer. Model-free, so it works on a blocked chatbot
      // too. On WhatsApp the number authenticates the request (R5).
      if (this.privacy) {
        // A lookup failure counts as a crisis: the privacy steps are skipped, the engine decides.
        const crisisKeyword = await Promise.resolve()
          .then(() =>
            this.templateService.isCrisisKeyword(
              inbound.text,
              contact.locale,
              chatbot.id,
            ),
          )
          .catch(() => true)
          // FX21 H1: a crisis the rate limit's check found is a crisis here too.
          .then((keyword) => keyword || Boolean(gateVerdict));
        // The shared conversation row holds the confirm question; wait for its copy (capped).
        if (!crisisKeyword && sharedCopy) {
          await Promise.race([
            sharedCopy.catch(() => false),
            new Promise((resolve) => setTimeout(resolve, 2_000).unref?.()),
          ]);
        }
        const fixed = await this.privacy.beforeTurn({
          chatbot,
          conversationId: conversation.id,
          contactId: sharedContactId,
          phone: contact.phoneE164,
          text: inbound.text,
          language: contact.locale,
          crisisKeyword,
        });
        if (fixed) {
          await this.reply(
            contact,
            conversation,
            inboundId,
            fixed.body,
            fixed.handledBy,
            startedAt,
          );
          return;
        }
      }

      // Every path from here replies — a keyword reply at once, the others after a model call —
      // unless a team member has the chat (chunk 11a), when only a crisis reply goes out, so no
      // typing dots. Placed HERE and no earlier because Meta's guidance is to show typing only when
      // a reply is coming: the silent exits above (opted out, blocked, rate-limited) must not leave
      // a bubble that never resolves. Not awaited, so it never delays the reply.
      const heldByPerson =
        ((await this.conversations
          ?.holderOf(conversation.id)
          .catch(() => null)) ?? null) !== null;
      if (!heldByPerson) {
        void this.showTyping(
          inbound.providerMessageId,
          inbound.text,
          contact.locale,
          chatbot.id,
          settings,
          number.creds,
        ).then((shown) => {
          // WA-A §4 (Q4 D24): Meta's bubble lasts about 25 s; a long turn keeps it up until the
          // reply goes (or a minute passes).
          if (shown)
            this.keepTyping(inboundId, inbound.providerMessageId, number.creds);
        });
      }

      // ── 6. Identity ──────────────────────────────────────────────────────
      // Who is asking, for the bot's "who can chat" list and per-organisation knowledge.
      // Re-resolved on every message, so a number mapped after someone first wrote starts working
      // on their next question.
      // A lookup failure counts as "not recognised" rather than failing the message: the keyword
      // replies the engine runs next — crisis above all — must never depend on knowing who asked.
      // FX2 R3: on a "recognised" assistant, only its own organisation's people count (any mapped
      // worker of any organisation did). A listed assistant may name other organisations, so
      // there everyone is resolved as before and the list decides.
      const identified = await this.identityService
        .identify(contact, await this.recognisedOrganisation(chatbot))
        .catch((error: unknown) => {
          this.logger.warn(
            `Identity lookup failed for contact ending ${contact.phoneLast4}; treated as ` +
              `unrecognised: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
          return { ...contact, userId: null, tenantId: null } as WaContact;
        });

      // ── 6b. A reminder's button (WA-B §4) ────────────────────────────────
      // Confirm is answered here with no model call; Change and Cancel go on as BT1's Move and
      // Cancel for that entry (the card asks first); a used or expired one reads as its words.
      if (inbound.actionId?.startsWith(OUTBOUND_PAYLOAD_PREFIX)) {
        const outcome = this.outboundActions
          ? await this.outboundActions
              .tap(inbound.actionId, {
                chatbotId: chatbot.id,
                conversationId: conversation.id,
                contactId: sharedContactId,
                language: replyLanguageOf(
                  inbound.text,
                  conversation.lastLanguage ?? contact.locale,
                ),
              })
              .catch(() => ({ kind: 'words' as const }))
          : ({ kind: 'words' } as const);
        if (outcome.kind === 'reply') {
          await this.reply(
            contact,
            conversation,
            inboundId,
            outcome.text,
            WaHandledBy.TAP,
            startedAt,
          );
          return;
        }
        inbound = {
          ...inbound,
          actionId: outcome.kind === 'bt1' ? outcome.actionId : undefined,
        };
      }

      // ── 7. The bot decides ───────────────────────────────────────────────
      // BT1: a tapped list row or button (its id is an action token), or a typed number from the
      // last numbered list, is a tap: it counts only in this conversation, for this person, and
      // the message kept and answered is what it stands for.
      const tap = this.actions
        ? await this.actions
            .whatsappTap(
              { actionId: inbound.actionId, text: inbound.text },
              {
                chatbotId: chatbot.id,
                conversationId: conversation.id,
                contactId: sharedContactId,
              },
            )
            .catch(() => undefined)
        : undefined;
      const said = tap?.ok ? tap.claims.text : inbound.text;
      if (tap?.ok) {
        await this.messageRepository.update({ id: inboundId }, { body: said });
      }
      // WA-C §3: never for someone opted out (a STOP that was also a crisis word reaches here).
      const campaignContext =
        contact.consentStatus !== WaConsentStatus.OPTED_OUT &&
        this.campaignContext
          ? await this.campaignContext
              .forReply(chatbot.id, contact.id)
              .catch(() => null)
          : null;
      let decision = await this.engine.respond({
        chatbot,
        settings,
        text: said,
        ...(gateVerdict ? { gateVerdict } : {}),
        ...(campaignContext ? { campaignContext } : {}),
        ...(tap ? { tap } : {}),
        language: contact.locale,
        history: await this.recentHistory(
          conversation.id,
          settings,
          sharedCopy,
        ),
        isFirstMessage: contact.messageCount === 1,
        sender: {
          externalId: waAddressOf(contact),
          label: `contact ending ${contact.phoneLast4}`,
          phone: contact.phoneE164,
          userId: identified.userId ?? null,
          tenantId: identified.tenantId ?? null,
        },
        channel: {
          type: 'whatsapp',
          capabilities: { maxReplyChars: 4096, streaming: false, media: true },
        },
        // The Agents v2 run's thread and the message its run id is derived from.
        conversationId: conversation.id,
        providerMessageId: inbound.providerMessageId,
        // The shared store's contact, for the run token (chunk 6): list tools act for this person.
        contactId: sharedContactId,
      });

      // A team member has this chat (chunk 11a): the engine didn't answer, so nothing is sent.
      // The message is kept for the team, and the inbox is told.
      if (decision.held) {
        await this.messageRepository.update(
          { id: inboundId },
          { status: WaMessageStatus.RECEIVED, handledBy: WaHandledBy.HELD },
        );
        void this.sharedStore?.sync([inboundId], inboundId);
        await this.handover?.afterDecision(chatbot, conversation.id, decision);
        return;
      }
      // Safety, Needs a person, and a second "I don't know" becoming the hand-over message.
      if (this.handover) {
        decision = await this.handover.afterDecision(
          chatbot,
          conversation.id,
          decision,
        );
      }

      // Stage 6: a blocked turn's fixed notification goes once per 24 hours per number per
      // chatbot, then the message is stored in silence (no loop of paid replies). A crisis reply
      // on a blocked turn always goes out.
      if (
        (decision.blocked || decision.off) &&
        decision.handledBy !== WaHandledBy.CRISIS &&
        !(await this.rateLimitService.shouldNotify(
          `${chatbot.id}:${waAddressOf(contact)}`,
          decision.blocked
            ? `blocked:${decision.blocked}`
            : `off:${decision.off}`,
          BLOCKED_NOTICE_TTL_SECONDS,
        ))
      ) {
        await this.discard(
          inboundId,
          `${decision.blocked ?? `off:${decision.off}`}: fixed notification already sent today`,
        );
        return;
      }

      // FX1 N8: the assistant's answer to a caption opens with "I can't see photos yet.", never
      // "Yes —" as if it had seen it. Crisis and fixed replies are left as they are.
      if (
        unseen &&
        decision.body &&
        [WaHandledBy.RAG, WaHandledBy.CLARIFIED, WaHandledBy.DECLINED].includes(
          decision.handledBy,
        )
      ) {
        decision = {
          ...decision,
          body: withNotSeenLead(
            decision.body,
            unseen,
            replyLanguageOf(inbound.text, contact.locale),
          ),
        };
      }

      // ── 8. Send and record ───────────────────────────────────────────────
      // A person's first hello also gets the first-message notice after the welcome message.
      const firstBody =
        contact.messageCount === 1
          ? withFirstMessageParts({
              body: decision.body,
              handledBy: decision.handledBy,
              bodyIsWelcome: decision.isWelcome,
              // Stage 4: the fixed start notice (an AI and people may read this chat).
              notice: startNotice({
                disclaimer: this.settingsService.renderPlaceholders(
                  settings.disclaimerText ?? '',
                  settings,
                ),
                language: replyLanguageOf(inbound.text, contact.locale),
                organisation: chatbot.name,
                reviewed: Boolean(chatbot.reviewNoticeAt),
              }),
            })
          : decision.body;
      // Stage 5 (D7): with memory on, the one consent question follows the agent's own reply
      // (after the start notice).
      // FX1 N26 (TF2): the first reply carries at most one notice line, the AI notice. The memory
      // line waits for the next reply (it stays unasked until then).
      const firstReply = contact.messageCount === 1;
      const consentQuestion = firstReply
        ? null
        : await this.privacy?.consentQuestion({
            chatbot,
            contactId: sharedContactId,
            decision,
            text: inbound.text,
            language: contact.locale,
          });
      // TF1 round 2 (Saathi B-2): the name they just gave is kept, and this reply says so, once.
      const nameNotice = await this.privacy?.nameNotice({
        chatbot,
        contactId: sharedContactId,
        decision,
        text: inbound.text,
        language: contact.locale,
      });
      // MM1: the library file the run chose, if this reply may carry one. Chosen before the reply
      // goes, since a recording's caption (WhatsApp shows none on audio) ends the reply's text.
      const libraryFile =
        this.mediaDelivery && decision.agent?.runId
          ? await this.mediaDelivery.forReply({
              chatbotId: chatbot.id,
              conversationId: conversation.id,
              contactId: sharedContactId ?? null,
              decision,
              question: said,
              channel: 'whatsapp',
              record: false,
            })
          : null;
      const audioCaption =
        libraryFile?.kind === 'audio' && libraryFile.caption?.trim()
          ? `\n_${libraryFile.caption.trim().replace(/_/g, ' ')}_`
          : '';
      // The name is still kept on the first reply; only its notice waits (FX1 N26).
      const body = [
        audioCaption ? `${firstBody}${audioCaption}` : firstBody,
        firstReply ? null : nameNotice?.notice,
        consentQuestion,
      ]
        .filter(Boolean)
        .join('\n\n');
      if (decision.language) {
        await this.contactRepository.update(
          { id: contact.id },
          { locale: decision.language },
        );
        await this.conversationRepository.update(
          { id: conversation.id },
          { lastLanguage: decision.language },
        );
      }
      // BT1: chips and cards from what this run's tools did, as a list message or reply buttons
      // (the numbered text if that can't be sent). None on a crisis, blocked or off reply.
      const language = replyLanguageOf(
        said,
        decision.language ?? contact.locale,
      );
      const parts = await this.parts?.partsFor({
        chatbotId: chatbot.id,
        conversationId: conversation.id,
        contactId: sharedContactId,
        runId: decision.agent?.runId,
        language,
        suppressed:
          decision.handledBy === WaHandledBy.CRISIS ||
          Boolean(decision.blocked) ||
          Boolean(decision.off),
        answered: false,
        ...(decision.sessionChoices
          ? { sessionChoices: decision.sessionChoices }
          : {}),
        // Good Bots phase 5: "Was this helpful?" with two buttons, as its owner set it.
        rate: asksFeedback(chatbot.settings, 'whatsapp', {
          handledBy: decision.handledBy,
          sessionEnded: sessionEndedIn(decision.retrievalMeta),
        }),
      });
      const shaped = whatsappReplyFor(body, parts, language);
      // Good Bots phase 5: with its reply style set to, a long reply it wrote goes as a few short
      // messages. Never one with taps, a crisis reply, or a fixed message.
      const messages =
        !shaped.interactive &&
        !shaped.numbered &&
        splitsOnWhatsApp(chatbot.settings?.replyStyle) &&
        [WaHandledBy.RAG, WaHandledBy.CLARIFIED, WaHandledBy.DECLINED].includes(
          decision.handledBy,
        )
          ? splitReply(shaped.text)
          : null;
      const copied = await this.reply(
        identified,
        conversation,
        inboundId,
        shaped.text,
        decision.handledBy,
        startedAt,
        {
          templateId: decision.templateId,
          citations: decision.citations,
          retrievalMeta: decision.retrievalMeta,
          language: decision.language ?? undefined,
          agent: decision.agent,
          interactive: shaped.interactive,
          numbered: shaped.numbered,
          messages,
        },
      );
      void this.afterReply(chatbot, conversation.id, decision, copied.copied);
      // SS1 S10: the person said yes to one check-in at the end of a session.
      if (decision.sessionCheckIn && sharedContactId) {
        await this.sessionCheckIns?.schedule({
          chatbotId: chatbot.id,
          contactId: sharedContactId,
          conversationId: conversation.id,
          ...decision.sessionCheckIn,
        });
      }
      // Good Bots phase 5: a session ended; queue the bot's follow-ups (each checked again when due).
      if (sharedContactId && inboundId) {
        await this.followUps?.afterReply({
          chatbot,
          contactId: sharedContactId,
          endedBy: inboundId,
          decision,
          // FX21 TA-18: a person writing Marathi gets the Marathi check-in when the bot has one.
          language: followUpLanguageOf(language, isMarathi(said)),
        });
      }
      // WA-A §2: a source document the run chose to send (`send_source_file`), after the reply.
      if (
        decision.agent?.runId &&
        decision.handledBy !== WaHandledBy.CRISIS &&
        !isFailedRun(decision.agent)
      ) {
        await this.sendSourceFiles(
          decision.agent.runId,
          chatbot.id,
          contact,
          conversation,
          inboundId,
          number.creds,
        );
      }
      // MM1: then the library file, as its own native message (the reply text always goes first).
      if (libraryFile) {
        await this.sendLibraryFile(libraryFile, {
          chatbotId: chatbot.id,
          contact,
          conversation,
          inReplyToId: inboundId,
          creds: number.creds,
          runId: decision.agent?.runId ?? null,
          question: said,
          reply: body,
        });
      }
      // Stage 5: two sources disagreed; the owner gets a question naming them. The generic gap
      // row below is then ignored (one row per message).
      if (decision.conflict && this.answerConflict) {
        await this.answerConflict
          .recordConflict({
            conversationId: conversation.id,
            messageId: inboundId,
            question: inbound.text,
            language: decision.language ?? contact.locale,
            result: decision.conflict,
          })
          .catch((error: unknown) =>
            this.logger.warn(
              `Could not record a source conflict: ${error instanceof Error ? error.message : 'unknown error'}`,
            ),
          );
      }
      if (decision.unanswered) {
        await this.recordUnanswered(
          inboundId,
          conversation.id,
          inbound.text,
          decision.language ?? contact.locale,
          decision.unanswered.reason,
          decision.unanswered.topSimilarity,
          decision.unanswered.hitCount,
        );
      }
      if (decision.alert) this.eventEmitter.emit('exception', decision.alert);
      this.announceAgentOutcome(chatbot, decision);
    } catch (error) {
      // Reached only when nothing has been sent — every send path above returns. Recorded on the
      // message and swallowed: rethrowing would redeliver and risk a second reply.
      const message =
        error instanceof Error ? error.message : 'unknown failure';
      this.logger.error(`WhatsApp inbound processing failed: ${message}`);
      await this.messageRepository.update(
        { id: inboundId },
        { status: WaMessageStatus.FAILED, errorMessage: message },
      );
      void this.sharedStore?.sync([inboundId], inboundId);
    }
  }

  /**
   * WA-A §2: send what a run's `send_source_file` chose, each as its own message saved like any
   * other reply (so the Inbox shows it, with delivery ticks). After the reply has gone, so this
   * never throws: a file that can't go is recorded as failed on its row and logged.
   */
  private async sendSourceFiles(
    runId: string,
    chatbotId: string,
    contact: WaContact,
    conversation: WaConversation,
    inReplyToId: string,
    creds: WaNumberCredentials | undefined,
  ): Promise<void> {
    if (!this.media) return;
    const docs = await this.media.sourceFilesFor(runId, chatbotId);
    for (const doc of docs) {
      let rowId: string | undefined;
      try {
        const row = await this.messageRepository.save(
          this.messageRepository.create({
            conversationId: conversation.id,
            contactId: contact.id,
            direction: WaMessageDirection.OUTBOUND,
            body: doc.title,
            handledBy: WaHandledBy.SOURCE_FILE,
            status: WaMessageStatus.QUEUED,
            inReplyToId,
          }),
        );
        rowId = row.id;
        const { providerMessageId } = await this.media.sendSourceFile(
          waAddressOf(contact),
          doc,
          creds,
        );
        await this.messageRepository.update(
          { id: row.id },
          { providerMessageId, status: WaMessageStatus.SENT },
        );
        // MM1: the Inbox shows the document itself, titled ("Sent: {title}").
        if (await this.sharedStore?.sync([row.id]).catch(() => false)) {
          await this.media.attachSourceFile(row.id, doc);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown error';
        this.logger.warn(`Source file not sent: ${reason}`);
        if (rowId) {
          await this.messageRepository
            .update(
              { id: rowId },
              { status: WaMessageStatus.FAILED, errorMessage: reason },
            )
            .catch(() => undefined);
        }
      } finally {
        if (rowId) void this.sharedStore?.sync([rowId]);
      }
    }
  }

  /**
   * MM1: one library file after the reply, saved as its own message like any other reply (so the
   * Inbox shows it, titled, with ticks) and recorded as sent only once it went. Never throws: the
   * reply has gone; a file that can't go is recorded as failed on its row.
   */
  private async sendLibraryFile(
    item: SendableMedia,
    ctx: {
      chatbotId: string;
      contact: WaContact;
      conversation: WaConversation;
      inReplyToId: string;
      creds: WaNumberCredentials | undefined;
      runId: string | null;
      question: string;
      reply: string;
    },
  ): Promise<void> {
    if (!this.media || !this.mediaDelivery) return;
    let rowId: string | undefined;
    try {
      const row = await this.messageRepository.save(
        this.messageRepository.create({
          conversationId: ctx.conversation.id,
          contactId: ctx.contact.id,
          direction: WaMessageDirection.OUTBOUND,
          body: item.title,
          handledBy: WaHandledBy.MEDIA,
          status: WaMessageStatus.QUEUED,
          inReplyToId: ctx.inReplyToId,
        }),
      );
      rowId = row.id;
      const { providerMessageId } = await this.media.sendLibraryMedia(
        waAddressOf(ctx.contact),
        item,
        ctx.creds,
      );
      await this.messageRepository.update(
        { id: row.id },
        { providerMessageId, status: WaMessageStatus.SENT },
      );
      await this.mediaDelivery.recordSent(item, {
        chatbotId: ctx.chatbotId,
        conversationId: ctx.conversation.id,
        runId: ctx.runId,
        channel: 'whatsapp',
        question: ctx.question,
        reply: ctx.reply,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Library file not sent: ${reason}`);
      if (rowId) {
        await this.messageRepository
          .update(
            { id: rowId },
            {
              status: WaMessageStatus.FAILED,
              errorMessage: MEDIA_NOT_SENT.refused,
            },
          )
          .catch(() => undefined);
      }
    } finally {
      if (rowId) {
        const copied = await this.sharedStore?.sync([rowId]).catch(() => false);
        if (copied !== false) await this.media.attachLibraryFile(rowId, item);
      }
    }
  }

  /**
   * The number the worker wrote to and the bot that answers it, or null when the message is
   * dropped unrecorded.
   *
   * The number decides whose bot this is: the settings, the organisation whose documents answer,
   * and the credentials the reply goes out with. A number disconnected while its message sat in the
   * queue is dropped — there are no credentials left to reply with.
   *
   * The bot is the one the number's connector is bound to, or for the env-configured platform
   * number the platform chatbot. A number bound to no bot is not answered — and not recorded,
   * since there is no bot whose conversations it would belong to.
   */
  private async resolveBot(
    inbound: InboundWhatsAppMessage,
  ): Promise<{ number: ResolvedWaNumber; chatbot: Chatbot } | null> {
    const number = await this.numberService.resolveForInbound(
      inbound.phoneNumberId,
    );
    if (!number) {
      this.logger.warn(
        `Dropping message ${inbound.providerMessageId}: phone number id ` +
          `${inbound.phoneNumberId} is not connected`,
      );
      return null;
    }
    const chatbot = number.connectorId
      ? await this.connectorService.chatbotFor(number.connectorId)
      : await this.platformChatbot();
    if (!chatbot) {
      this.logger.warn(
        `Dropping message ${inbound.providerMessageId}: the number is not bound to a chatbot`,
      );
      return null;
    }
    return { number, chatbot };
  }

  /**
   * Over the limit: told once per window, then discarded in silence. Returns true when the message
   * was rate-limited.
   *
   * Keyed per (number, sender): a worker's budget on one organisation's bot is not spent by their
   * questions to another's. The platform number keeps its original keys.
   */
  private async handleRateLimit(
    number: ResolvedWaNumber,
    contact: WaContact,
    conversation: WaConversation,
    inboundId: string,
    settings: WhatsAppBotSettings,
    startedAt: number,
    crisisAtGate: () => Promise<
      Awaited<ReturnType<ChatbotEngineService['crisisAtGate']>>
    >,
  ): Promise<{ limited: boolean; gateVerdict?: GateVerdict }> {
    const rateKey = number.id
      ? `${number.id}:${waAddressOf(contact)}`
      : waAddressOf(contact);
    const limit = await this.rateLimitService.check(rateKey, settings);
    if (limit.allowed) return { limited: false };
    // FX21 H1: never refused before the full crisis check. A crisis (or a check that couldn't run)
    // goes on, uncounted against the "told once" notice.
    const found = await crisisAtGate();
    if (found) {
      return {
        limited: false,
        ...(found.kind === 'verdict'
          ? { gateVerdict: { verdict: found.verdict, path: found.path } }
          : {}),
      };
    }
    const notify = await this.rateLimitService.shouldNotify(
      rateKey,
      limit.window ?? 'minute',
    );
    if (notify) {
      await this.reply(
        contact,
        conversation,
        inboundId,
        settings.rateLimitText,
        WaHandledBy.RATE_LIMITED,
        startedAt,
      );
    } else {
      await this.discard(inboundId, 'rate limited (already notified)');
    }
    return { limited: true };
  }

  /**
   * FX21 H1: the engine's gate check for a message over the rate limit, with this chat's history.
   * Its classifier call is a blocked turn's (`crisis_check_blocked`). Never throws: a failure is
   * "unknown", which lets the message through.
   */
  private async crisisAtGate(
    chatbot: Chatbot,
    settings: WhatsAppBotSettings,
    contact: WaContact,
    conversation: WaConversation,
    { text, sharedCopy }: { text: string; sharedCopy?: Promise<boolean> },
  ): Promise<Awaited<ReturnType<ChatbotEngineService['crisisAtGate']>>> {
    try {
      const history = await this.recentHistory(
        conversation.id,
        settings,
        sharedCopy,
      );
      return await usageContext.run(
        {
          channel: UsageChannel.WHATSAPP,
          runKind: UsageKind.CUSTOMER_REPLY,
          chatbotId: chatbot.id,
          creatorUserId: chatbot.createdBy ?? null,
        },
        () =>
          this.engine.crisisAtGate({
            chatbot,
            settings,
            text,
            language: contact.locale,
            history,
            sender: {
              externalId: waAddressOf(contact),
              label: `contact ending ${contact.phoneLast4}`,
              phone: contact.phoneE164,
            },
            channel: {
              type: 'whatsapp',
              capabilities: {
                maxReplyChars: 4096,
                streaming: false,
                media: true,
              },
            },
            conversationId: conversation.id,
          }),
      );
    } catch {
      return { kind: 'unknown' };
    }
  }

  // ─────────────────────────────────────────────────────────────── consent

  /**
   * Handle STOP / START and the first-contact disclaimer.
   *
   * Returns true when this step produced the reply.
   *
   * The disclaimer is PREFIXED onto the answer to the worker's real question rather than sent as a
   * standalone message. A bare disclaimer reads as a bot that ignored you, and it costs the worker a
   * round trip to ask again.
   */
  private async handleConsent(
    contact: WaContact,
    conversation: WaConversation,
    inboundId: string,
    text: string,
    settings: WhatsAppBotSettings,
    startedAt: number,
    chatbotId: string,
    chatbot?: Pick<Chatbot, 'purpose' | 'settings'>,
  ): Promise<boolean> {
    const normalised = ChatbotReplyService.normalise(text);
    // Good Bots phase 1: a guided session the person is part-way through, if any.
    const sessionOpen = (): Promise<{
      script: SessionScript;
      step: SessionStep;
    } | null> =>
      chatbot && this.sessions
        ? this.sessions.inProgress(chatbot, conversation.id).catch(() => null)
        : Promise.resolve(null);
    // A STOP or START phrase says its own language ("band karo"); otherwise the chat's.
    const language = (): ReplyLanguage =>
      (['hi', 'hi-latn'] as const).find((lang) =>
        [...OPT_OUT_PHRASES[lang], ...(OPT_IN_PHRASES[lang] ?? [])].some(
          (phrase) => ChatbotReplyService.normalise(phrase) === normalised,
        ),
      ) ?? replyLanguageOf(text, conversation.lastLanguage ?? contact.locale);

    if (OPT_OUT_ANY.has(normalised)) {
      const optedOutAt = new Date();
      await this.contactRepository.update(
        { id: contact.id },
        { consentStatus: WaConsentStatus.OPTED_OUT, optedOutAt },
      );
      // Held on this message's copy too, so its reply never marks them as having agreed.
      contact.consentStatus = WaConsentStatus.OPTED_OUT;
      contact.optedOutAt = optedOutAt;
      // WA-B §2: the opt-in ledger records it for each assistant this number chats with.
      void this.consentLedger
        ?.recordKeyword(contact.id, 'opt_out')
        .catch(() => undefined);
      // WA-B: the crisis keyword check comes first. A STOP phrase that is also a crisis keyword
      // still opts them out, but gets the crisis reply from the engine, not the opt-out line. A
      // failed lookup sends the opt-out line: the message is only a STOP phrase.
      const crisis = await Promise.resolve()
        .then(() =>
          this.templateService.isCrisisKeyword(text, contact.locale, chatbotId),
        )
        .catch(() => false);
      if (crisis) return false;
      // Good Bots phase 1: part-way through a session, the session waits where it was, and the
      // opt-out line says START carries it on (the crisis keyword check above read it first).
      if (await sessionOpen()) {
        await this.reply(
          contact,
          conversation,
          inboundId,
          sessionStoppedLine(language()),
          WaHandledBy.CONSENT,
          startedAt,
        );
        return true;
      }
      const template = (
        await this.templateService.findByKind(WaTemplateKind.CONSENT, chatbotId)
      ).find((t) => t.patterns.some((p) => OPT_OUT_WORDS.has(p.toLowerCase())));
      await this.reply(
        contact,
        conversation,
        inboundId,
        this.settingsService.renderPlaceholders(
          template?.responseText ??
            'You will not receive any more messages. Reply START at any time to opt back in.',
          settings,
        ),
        WaHandledBy.CONSENT,
        startedAt,
        { templateId: template?.id },
      );
      return true;
    }

    if (contact.consentStatus === WaConsentStatus.OPTED_OUT) {
      if (OPT_IN_ANY.has(normalised)) {
        await this.contactRepository.update(
          { id: contact.id },
          {
            consentStatus: WaConsentStatus.GRANTED,
            consentGrantedAt: new Date(),
            optedOutAt: null,
          },
        );
        void this.consentLedger
          ?.recordKeyword(contact.id, 'opt_in')
          .catch(() => undefined);
        // Good Bots phase 1: back from a STOP part-way through a session, it carries on: the
        // waiting step again, with its buttons, rather than the start notice they already read.
        const open = await sessionOpen();
        if (open) {
          const lang = language();
          const options = choicesOf(open.step);
          const parts = options.length
            ? await this.parts
                ?.partsFor({
                  chatbotId,
                  conversationId: conversation.id,
                  contactId: null,
                  language: lang,
                  suppressed: false,
                  answered: false,
                  sessionChoices: { label: open.script.title, options },
                })
                .catch(() => undefined)
            : undefined;
          const shaped = whatsappReplyFor(
            `${sessionResumedLine(lang)}\n\n${open.step.text}`,
            parts,
            lang,
          );
          await this.reply(
            contact,
            conversation,
            inboundId,
            shaped.text,
            WaHandledBy.CONSENT,
            startedAt,
            { interactive: shaped.interactive, numbered: shaped.numbered },
          );
          return true;
        }
        await this.reply(
          contact,
          conversation,
          inboundId,
          this.settingsService.renderPlaceholders(
            settings.disclaimerText,
            settings,
          ),
          WaHandledBy.CONSENT,
          startedAt,
        );
        return true;
      }
      // Anything else from an opted-out number is dropped in silence. Replying at all — even
      // "you have opted out" — is a message they explicitly asked not to receive.
      // TODO(SF1): an opted-out (STOP) person's crisis message gets the crisis reply, a flag and a
      // team alert. Unchanged in FX2 (Stop 1, choice 3).
      await this.discard(inboundId, 'the contact has opted out');
      return true;
    }

    return false;
  }

  /**
   * After the reply has been sent and recorded, tell the Agents v2 listener. The fallback alert is
   * throttled per bot and reason by its listener (AgentRuntimeAlertThrottle), so it is announced
   * here rather than emitted as an alert.
   */
  private announceAgentOutcome(
    chatbot: Pick<Chatbot, 'id' | 'name'>,
    decision: Pick<ChatbotDecision, 'agent'>,
  ): void {
    if (isFailedRun(decision.agent)) {
      this.eventEmitter.emit(AGENT_FALLBACK_EVENT, {
        chatbot: { id: chatbot.id, name: chatbot.name },
        reason: decision.agent.fallbackReason,
      } satisfies AgentFallbackEvent);
    }
  }

  /**
   * The bot that answers the env-configured platform number, which has no connector: the
   * `platformChatbotId` in the default settings.
   */
  private async platformChatbot(): Promise<Chatbot | null> {
    const { platformChatbotId } = await this.settingsService.get();
    if (!platformChatbotId) return null;
    return this.chatbotRepository.findOne({
      where: { id: platformChatbotId, archivedAt: IsNull() },
    });
  }

  /**
   * Meta's typing indicator for this message (it also marks it read), unless the bot has "Show
   * typing" off. Skipped for a crisis keyword: that reply goes out at once, and dots before a safety
   * message add nothing. Best effort: any failure, the keyword lookup's included, is swallowed — a
   * lookup that fails shows the dots, as before this setting existed.
   */
  /** WA-A §4: the refresh timers of turns still being answered, by inbound message id. */
  private readonly typing = new Map<string, NodeJS.Timeout>();

  /**
   * WA-A §4: re-send "typing…" every TYPING_REFRESH_MS while the reply is being written, so a turn
   * longer than Meta's ~25 s bubble still shows it; stopped by the reply (`reply`) or after
   * TYPING_MAX_MS. Never keeps the process alive.
   */
  private keepTyping(
    inboundId: string,
    providerMessageId: string,
    creds: WaNumberCredentials | undefined,
  ): void {
    if (!this.provider.showTypingIndicator || this.typing.has(inboundId))
      return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= TYPING_MAX_MS) {
        this.stopTyping(inboundId);
        return;
      }
      void this.provider
        .showTypingIndicator?.(providerMessageId, creds)
        ?.catch(() => undefined);
    }, TYPING_REFRESH_MS);
    timer.unref?.();
    this.typing.set(inboundId, timer);
  }

  private stopTyping(inboundId: string): void {
    const timer = this.typing.get(inboundId);
    if (timer) clearInterval(timer);
    this.typing.delete(inboundId);
  }

  private async showTyping(
    providerMessageId: string,
    text: string,
    language: string | null | undefined,
    chatbotId: string,
    settings: WhatsAppBotSettings,
    creds: WaNumberCredentials | undefined,
  ): Promise<boolean> {
    if (settings.showTyping === false) return false;
    let crisis = false;
    try {
      crisis = await this.templateService.isCrisisKeyword(
        text,
        language,
        chatbotId,
      );
    } catch {
      // Unknown: show the dots, as before.
    }
    if (crisis) return false;
    await this.provider
      .showTypingIndicator?.(providerMessageId, creds)
      ?.catch(() => undefined);
    return true;
  }

  private async recentHistory(
    conversationId: string,
    settings?: WhatsAppBotSettings,
    sharedCopy?: Promise<boolean>,
  ): Promise<{ role: string; content: string }[]> {
    // `readHistoryFrom: shared` (chunk 12): the same history from the shared store, once this
    // message's copy has landed; otherwise, or on any failure, from wa_messages as always.
    if (settings && sharedCopy && this.sharedStore?.readsShared(settings)) {
      const shared = await this.sharedStore.history(conversationId, sharedCopy);
      if (shared) return shared;
    }
    const rows = await this.messageRepository.find({
      where: { conversationId },
      order: { createdAt: 'DESC' },
      take: MAX_HISTORY_MESSAGES,
      select: ['direction', 'body', 'createdAt'],
    });
    return rows
      .reverse()
      .map((row) => ({
        role:
          row.direction === WaMessageDirection.INBOUND ? 'user' : 'assistant',
        content: row.body,
      }))
      .filter((turn) => turn.content?.trim());
  }

  // ─────────────────────────────────────────────────────────────── plumbing

  /**
   * The contact for this sender and business number: by phone when Meta sent one, else by their
   * business-scoped user ID (WA-A §4). When both arrive, a contact found by one learns the other,
   * so the same person stays one thread when Meta later sends only their ID.
   */
  private async resolveContact(
    inbound: InboundWhatsAppMessage,
    businessNumberId: string | null,
  ): Promise<WaContact> {
    const now = new Date();
    const phone = inbound.from || null;
    const bsuid = inbound.fromUserId || null;
    const scope = { businessNumberId: businessNumberId ?? IsNull() };
    const existing =
      (phone
        ? await this.contactRepository.findOne({
            where: { phoneE164: phone, ...scope },
          })
        : null) ??
      (bsuid
        ? await this.contactRepository.findOne({
            where: { bsuid, ...scope },
          })
        : null);
    if (existing) {
      const learned = {
        ...(bsuid && !existing.bsuid ? { bsuid } : {}),
        ...(phone && !existing.phoneE164
          ? { phoneE164: phone, phoneLast4: lastFourOf(phone) }
          : {}),
      };
      await this.contactRepository.update(
        { id: existing.id },
        {
          lastSeenAt: now,
          messageCount: existing.messageCount + 1,
          ...learned,
        },
      );
      return {
        ...existing,
        ...learned,
        messageCount: existing.messageCount + 1,
      };
    }

    return this.contactRepository.save(
      this.contactRepository.create({
        phoneE164: phone,
        bsuid,
        businessNumberId,
        phoneLast4: lastFourOf(phone ?? bsuid ?? ''),
        consentStatus: WaConsentStatus.PENDING,
        firstSeenAt: now,
        lastSeenAt: now,
        messageCount: 1,
      }),
    );
  }

  /**
   * Find the open thread or start a new one.
   *
   * WhatsApp has no session concept, so one is defined: `conversationIdleMinutes` of silence closes
   * the thread. Without it the RAG agent would eventually be handed a month-old exchange as context
   * for today's question, which is worse than no context.
   */
  private async resolveConversation(
    contact: WaContact,
    settings: WhatsAppBotSettings,
    chatbotId: string,
    connectorId: string | null,
  ): Promise<WaConversation> {
    const now = new Date();
    const cutoff = new Date(
      now.getTime() - settings.conversationIdleMinutes * 60_000,
    );

    const open = await this.conversationRepository
      .createQueryBuilder('c')
      .where('c.contactId = :contactId', { contactId: contact.id })
      .andWhere('c.lastMessageAt >= :cutoff', { cutoff })
      // A thread belongs to the bot that started it: when a number moves to another bot, the
      // next message starts a fresh thread instead of handing the new bot the old one's history.
      .andWhere('c.chatbotId = :chatbotId', { chatbotId })
      .orderBy('c.lastMessageAt', 'DESC')
      .getOne();

    if (open) {
      await this.conversationRepository.update(
        { id: open.id },
        { lastMessageAt: now, messageCount: open.messageCount + 1 },
      );
      return open;
    }

    return this.conversationRepository.save(
      this.conversationRepository.create({
        contactId: contact.id,
        chatbotId,
        connectorId,
        startedAt: now,
        lastMessageAt: now,
        messageCount: 1,
      }),
    );
  }

  /**
   * Persist the outbound row, then send, then record the result.
   *
   * Persisted as `queued` BEFORE the send so a crash between the two is visible as a queued message
   * that never went out, rather than invisible. A send failure is recorded and swallowed — see the
   * class invariant.
   */
  /** BT1: the reply with its numbered choices when it has any (remembered for a typed number). */
  private async sendNumberedOrText(
    contact: WaContact,
    conversation: WaConversation,
    body: string,
    numbered: { text: string; tokens: string[] } | null | undefined,
    creds: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    if (!numbered) {
      return this.provider.sendText(
        waAddressOf(contact),
        markdownToWhatsApp(body),
        creds,
      );
    }
    const sent = await this.provider.sendText(
      waAddressOf(contact),
      markdownToWhatsApp(numbered.text),
      creds,
    );
    await this.actions?.rememberNumbered(conversation.id, numbered.tokens);
    return sent;
  }

  /**
   * Good Bots phase 5: a split reply's messages, one after another with a short pause, starting
   * from the first that hasn't gone. The stored row keeps the whole reply and the last message's id.
   */
  private async sendInTurn(
    contact: WaContact,
    messages: string[],
    delivered: { count: number },
    creds: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    let last: { providerMessageId: string } | null = null;
    while (delivered.count < messages.length) {
      if (delivered.count > 0) {
        await new Promise((done) => setTimeout(done, SPLIT_REPLY_PAUSE_MS));
      }
      last = await this.provider.sendText(
        waAddressOf(contact),
        markdownToWhatsApp(messages[delivered.count]),
        creds,
      );
      delivered.count += 1;
    }
    return last as { providerMessageId: string };
  }

  private async reply(
    contact: WaContact,
    conversation: WaConversation,
    inReplyToId: string,
    body: string,
    handledBy: WaHandledBy,
    startedAt: number,
    extra: {
      templateId?: string;
      citations?: Record<string, any>[];
      retrievalMeta?: Record<string, any>;
      language?: string;
      /** The Agents v2 run behind this reply; v1 replies leave the run columns unset. */
      agent?: AgentRunRef;
      /** BT1: the reply's taps as a list message or reply buttons, tried first. */
      interactive?: WhatsAppInteractive | null;
      /** BT1: the same taps as numbered text, when the interactive send can't go. */
      numbered?: { text: string; tokens: string[] } | null;
      /** Good Bots phase 5: the body as a few short messages, sent in turn (`splitReply`). */
      messages?: string[] | null;
    } = {},
  ): Promise<{ copied: Promise<boolean> | undefined }> {
    this.stopTyping(inReplyToId);
    const outbound = await this.messageRepository.save(
      this.messageRepository.create({
        conversationId: conversation.id,
        contactId: contact.id,
        direction: WaMessageDirection.OUTBOUND,
        body,
        handledBy,
        templateId: extra.templateId ?? null,
        citations: extra.citations ?? null,
        retrievalMeta: extra.retrievalMeta ?? null,
        language: extra.language ?? null,
        latencyMs: Date.now() - startedAt,
        status: WaMessageStatus.QUEUED,
        inReplyToId,
        ...(extra.agent
          ? {
              agentRunId: extra.agent.runId,
              agentRuntime: extra.agent.runtime,
            }
          : {}),
      }),
    );

    let sent = false;
    let lastReason = 'unknown error';
    // How many of a split reply's messages went, so a retry sends only the rest.
    const delivered = { count: 0 };

    // RETRY the send, then ALERT if it still fails. Otherwise a worker who asked a question —
    // possibly a CRISIS question, since the crisis paths reply through this same method — would
    // simply never hear back, and nobody would be told. The crisis branches alert when a crisis
    // FIRES; this covers the reply that carries the safety number to the worker.
    //
    // Budget: SEND_MAX_ATTEMPTS × the provider's own 15s timeout + the pauses between them, which is
    // sized to stay inside the inbound consumer's 60s SQS visibility window alongside the retrieval
    // that ran before it. See SEND_MAX_ATTEMPTS.
    for (let attempt = 1; attempt <= SEND_MAX_ATTEMPTS; attempt++) {
      const attemptStartedAt = Date.now();
      try {
        const creds = await this.numberService.credentialsFor(
          contact.businessNumberId,
        );
        if (!creds) {
          throw new Error(
            "This organisation's WhatsApp number has been disconnected",
          );
        }
        // BT1: the interactive message first (a reply to the person's message is inside the
        // 24-hour window); if it can't go, the numbered text, where a typed number is the tap.
        let providerMessageId: string;
        const interactive =
          attempt === 1 && extra.interactive && this.provider.sendInteractive
            ? extra.interactive
            : null;
        if (interactive) {
          try {
            ({ providerMessageId } = await this.provider.sendInteractive!(
              waAddressOf(contact),
              { ...interactive, body: markdownToWhatsApp(interactive.body) },
              creds,
            ));
          } catch (error) {
            this.logger.warn(
              `Interactive send failed; sending the numbered text: ${error instanceof Error ? error.message : 'unknown'}`,
            );
            ({ providerMessageId } = await this.sendNumberedOrText(
              contact,
              conversation,
              body,
              extra.numbered,
              creds,
            ));
          }
        } else if (extra.messages && extra.messages.length > 1) {
          ({ providerMessageId } = await this.sendInTurn(
            contact,
            extra.messages,
            delivered,
            creds,
          ));
        } else {
          ({ providerMessageId } = await this.sendNumberedOrText(
            contact,
            conversation,
            body,
            extra.numbered,
            creds,
          ));
        }
        await this.messageRepository.update(
          { id: outbound.id },
          { providerMessageId, status: WaMessageStatus.SENT },
        );
        await this.messageRepository.update(
          { id: inReplyToId },
          { status: WaMessageStatus.SENT, handledBy },
        );
        if (attempt > 1) {
          this.logger.info(
            `WhatsApp send succeeded on attempt ${attempt}/${SEND_MAX_ATTEMPTS}`,
          );
        }
        sent = true;
        break;
      } catch (error) {
        lastReason = error instanceof Error ? error.message : 'unknown error';
        const attemptMs = Date.now() - attemptStartedAt;
        this.logger.error(
          `WhatsApp send failed (attempt ${attempt}/${SEND_MAX_ATTEMPTS}, ` +
            `${attemptMs}ms): ${lastReason}`,
        );

        if (attempt >= SEND_MAX_ATTEMPTS) break;

        // Only a TRANSIENT failure is worth a second attempt. A 4xx from Meta — an invalid number, a
        // closed 24-hour customer-service window, a template rejection — will be refused identically,
        // and retrying it spends the visibility window to arrive at the same place.
        if (!isRetryableSendFailure(error)) {
          this.logger.warn(
            'Not retrying the WhatsApp send — the provider rejected it terminally',
          );
          break;
        }
        // A slow failure means the provider is struggling; a second full-length request would risk
        // the visibility window for little gain. Fast failures (connection reset, 502) are the ones
        // a retry actually fixes.
        if (attemptMs > SEND_RETRY_MAX_ATTEMPT_MS) {
          this.logger.warn(
            `Not retrying the WhatsApp send — the failed attempt took ${attemptMs}ms, ` +
              `above the ${SEND_RETRY_MAX_ATTEMPT_MS}ms retry ceiling`,
          );
          break;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, SEND_RETRY_DELAY_MS),
        );
      }
    }

    if (!sent) {
      await this.messageRepository.update(
        { id: outbound.id },
        { status: WaMessageStatus.FAILED, errorMessage: lastReason },
      );
      await this.messageRepository.update(
        { id: inReplyToId },
        { status: WaMessageStatus.FAILED, errorMessage: lastReason, handledBy },
      );

      // Routed to the same Slack path the crisis branches use. An undelivered reply is only ever
      // discoverable by querying wa_messages for FAILED rows, which is not something anyone does
      // unprompted. Escalated hardest when the undelivered reply was a CRISIS reply: that is a
      // worker in danger who was sent a safety number that never arrived, and it needs a human now.
      const isCrisisReply = handledBy === WaHandledBy.CRISIS;
      this.eventEmitter.emit('exception', {
        statusCode: 500,
        timestamp: new Date().toISOString(),
        path: 'whatsapp/send-failed',
        message:
          `${isCrisisReply ? 'A CRISIS reply' : 'A reply'} to a WhatsApp worker ` +
          `(contact ends ${contact.phoneLast4}) could not be delivered: ${lastReason}. ` +
          `Handled by ${handledBy}. Outbound message ${outbound.id}. ` +
          (isCrisisReply
            ? 'The worker was NOT given the escalation contact — reach them another way.'
            : 'The worker received no answer to their question.'),
        type: isCrisisReply
          ? 'WhatsApp Crisis Reply Undelivered'
          : 'WhatsApp Reply Undelivered',
      } as NotificationErrorType);
    }

    // Record consent on the first successful exchange, not before: a disclaimer that failed to send
    // has not been shown, and marking it granted would mean the worker never sees it.
    if (sent && contact.consentStatus === WaConsentStatus.PENDING) {
      await this.contactRepository.update(
        { id: contact.id },
        {
          consentStatus: WaConsentStatus.GRANTED,
          consentGrantedAt: new Date(),
        },
      );
    }

    // After the send, in the background: both rows' final state to the shared store. Returned so
    // memory (chunk 8a) can wait for the copy; callers that don't need it don't await it.
    // Wrapped, so returning it never makes this method wait for the copy.
    return {
      copied: this.sharedStore?.sync([inReplyToId, outbound.id], inReplyToId),
    };
  }

  /**
   * Memory, light (chunk 8a), once the reply's copy is in the shared store: what the run asked to
   * remember, decided from the stored reply, and the chat's rolling summary. Never throws; nobody
   * waits for it.
   */
  private async afterReply(
    chatbot: Chatbot,
    conversationId: string,
    decision: Pick<ChatbotDecision, 'agent' | 'payer'>,
    copied: Promise<boolean> | undefined,
  ): Promise<void> {
    if (!copied || (!this.memory && !this.summaries)) return;
    const repliedAt = Date.now();
    try {
      if (!(await copied)) return;
      await usageContext.run(
        {
          channel: UsageChannel.WHATSAPP,
          runKind: UsageKind.CUSTOMER_REPLY,
          chatbotId: chatbot.id,
          creatorUserId: chatbot.createdBy ?? null,
          // Stage 6: the payer stamped on the turn (the chatbot's budget) pays for these too.
          payerAccountId: decision.payer?.accountId ?? null,
          endPersonId: decision.payer?.endPersonId ?? null,
        },
        () =>
          Promise.all([
            this.memory?.afterTurn({
              chatbot,
              conversationId,
              runId: decision.agent?.runId,
              pending:
                decision.agent?.runtime === AgentRuntimeUsed.V2
                  ? decision.agent.memory
                  : undefined,
              repliedAt,
            }),
            this.summaries?.afterTurn(chatbot, conversationId),
          ]),
      );
    } catch {
      // Each step logs its own failure; the reply has already gone out.
    }
  }

  private async discard(messageId: string, reason: string): Promise<void> {
    this.logger.info(`Discarding inbound message: ${reason}`);
    await this.messageRepository.update(
      { id: messageId },
      { status: WaMessageStatus.DISCARDED, errorMessage: reason },
    );
    void this.sharedStore?.sync([messageId], messageId);
  }

  private async recordUnanswered(
    messageId: string,
    conversationId: string,
    question: string,
    language: string | null | undefined,
    reason: WaUnansweredReason,
    topSimilarity: number | null,
    hitCount: number,
  ): Promise<void> {
    try {
      await this.unansweredRepository
        .createQueryBuilder()
        .insert()
        .into(WaUnansweredQuestion)
        .values({
          messageId,
          conversationId,
          questionText: question,
          language: language ?? null,
          reason,
          topSimilarity:
            topSimilarity === null ? null : String(topSimilarity.toFixed(4)),
          hitCount,
        })
        // Unique on message_id: a redelivery must not double-file the same gap.
        .orIgnore()
        .execute();
    } catch (error) {
      // Never fail a reply that already went out over a bookkeeping row.
      this.logger.error(
        `Could not record an unanswered question: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * FX2 R3: the organisation a "recognised" assistant recognises: its creator's. Null for other
   * modes, and for an assistant whose creator has none (Ally's own), which keep the old check.
   */
  private async recognisedOrganisation(
    chatbot: Pick<Chatbot, 'accessMode' | 'createdBy'>,
  ): Promise<string | null> {
    if (accessModeFor(chatbot, 'whatsapp') !== ChatbotAccessMode.RECOGNISED)
      return null;
    if (!chatbot.createdBy) return null;
    try {
      const [row] = await this.chatbotRepository.query(
        `SELECT tenant_id FROM users WHERE id = $1`,
        [chatbot.createdBy],
      );
      return row?.tenant_id ? String(row.tenant_id) : null;
    } catch {
      return null;
    }
  }
}
