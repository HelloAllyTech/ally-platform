import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AgentRuntimeUsed } from '../enum/chatbot.enum';
import { LoggerService } from '../../logger/logger.service';
import type { AgentActivity } from '../../ai/dto/knowledge.dto';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import {
  AgentGatewayService,
  tapRunIdFor,
} from '../agent-tools/agent-gateway.service';
import { ListConsentService } from '../agent-tools/list-consent.service';
import type { WriteOffer } from '../agent-tools/list-consent';
import {
  isPlainYes,
  offerAction,
  questionShown,
} from '../agent-tools/list-consent';
import {
  isPreviewConversation,
  ListToolsService,
} from '../agent-tools/list-tools.service';
import { FEEDBACK_UPSERT } from '../bot-page/answer-feedback.sql';
import { asksFeedback, sessionEndedIn } from '../feedback/feedback-asks';
import type { CardHeadline } from '../agent-tools/entry-words';
import { replyLanguageOf } from '../engine/reply-language';
import type { ReplyLanguage } from '../engine/reply-language';
import type {
  ChatTurn,
  ChatbotDecision,
  TapTurn,
} from '../engine/chatbot-engine.types';
import { typedNumber } from './whatsapp-parts';
import { headlineFor } from '../agent-tools/entry-words';
import {
  CALLBACK_CANCELLED_LINE,
  CANCELLED_LINE,
  DONE_LINE,
  FEEDBACK_ASK,
  SIGNED_UP_LINE,
  LIST_NEXT_STEP,
  NEXT_STEP,
  TAP_REPLY,
  fillCopy,
} from './action-copy';
import type { ReplyParts } from './action-parts.service';
import { ActionTokenService, type ActionClaims } from './action-token.service';

/** What a tap answered in code returns: the reply, and parts to show instead of the run's. */
export type TapDecision = ChatbotDecision & { parts?: ReplyParts };

/**
 * Answers a tap in code (BT1 §2), after the engine's gates (the crisis keyword check, access,
 * credits, an off chatbot) have run on it as on a typed message:
 * - Confirm writes the offer the card showed through the gateway (same tool, list rules,
 *   per-person scope, consent, idempotency), with no model call, and returns the done line;
 * - Keep it drops the pending cancel;
 * - Helpful or Not helpful (Good Bots phase 5) rates the reply the buttons came with, and thanks;
 * - a button that no longer works says so.
 * Every other tap returns null: the engine answers it like the words it stands for.
 */
@Injectable()
export class ActionsService {
  private readonly logger = LoggerService.getInstance(ActionsService.name);

  constructor(
    private readonly gateway: AgentGatewayService,
    private readonly listTools: ListToolsService,
    private readonly tokens: ActionTokenService,
    @Optional() private readonly consent?: ListConsentService,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  /** Redeems a token for a channel, which then stores the tap's words as the person's message. */
  redeem(
    token: string,
    where: {
      chatbotId: string;
      conversationId: string;
      contactId: string | null;
    },
  ): ReturnType<ActionTokenService['redeem']> {
    return this.tokens.redeem(token, where);
  }

  /**
   * WhatsApp (BT1 §3): a tapped list row or reply button carries its token as its id; a typed
   * number counts as the tap it stands for in the last numbered list. Anything else is typed, and
   * ends that list.
   */
  async whatsappTap(
    inbound: { actionId?: string; text: string },
    where: {
      chatbotId: string;
      conversationId: string;
      contactId: string | null;
    },
  ): Promise<TapTurn | undefined> {
    if (inbound.actionId) return this.tokens.redeem(inbound.actionId, where);
    const n = typedNumber(inbound.text);
    if (n) {
      const token = await this.tokens.numbered(where.conversationId, n);
      if (token) return this.tokens.redeem(token, where);
      return undefined;
    }
    await this.tokens.forgetNumbered(where.conversationId);
    return undefined;
  }

  /** The numbered text went out: a typed number now stands for these taps. */
  rememberNumbered(conversationId: string, tokens: string[]): Promise<void> {
    return this.tokens.rememberNumbered(conversationId, tokens);
  }

  /** A crisis reply went out: the pending write is dropped (BT1, crisis between taps). */
  async forgetOffer(chatbotId: string, conversationId: string): Promise<void> {
    await this.consent?.consume(chatbotId, conversationId);
  }

  async perform(turn: ChatTurn): Promise<TapDecision | null> {
    const tap = turn.tap;
    if (!tap) return null;
    const language = replyLanguageOf(turn.text ?? '', turn.language);
    const words = TAP_REPLY[language];
    if (!tap.ok) {
      return {
        handledBy: WaHandledBy.TAP,
        body: tap.reason === 'not_yours' ? words.notYours : words.expired,
      };
    }
    const { claims, firstUse } = tap;
    if (claims.kind === 'confirm' && claims.offer) {
      return this.confirm(turn, claims.offer, language);
    }
    if (!firstUse) {
      return { handledBy: WaHandledBy.TAP, body: words.already };
    }
    if (claims.kind === 'choose' && claims.fill) {
      const proposed = await this.propose(turn, claims.fill);
      if (proposed) return proposed;
    }
    if (claims.kind === 'keep') {
      await this.consent?.consume(turn.chatbot.id, turn.conversationId ?? '');
      return { handledBy: WaHandledBy.TAP, body: words.kept };
    }
    if (claims.kind === 'rate') {
      await this.rate(turn, claims);
      // Thanked in the language of the button tapped ("Madadgaar" reads as no language at all).
      const asked =
        (Object.keys(FEEDBACK_ASK) as ReplyLanguage[]).find(
          (l) =>
            FEEDBACK_ASK[l].up === claims.text ||
            FEEDBACK_ASK[l].down === claims.text,
        ) ?? language;
      return { handledBy: WaHandledBy.TAP, body: FEEDBACK_ASK[asked].thanks };
    }
    // choose, change, cancel, move, ask: the agent answers the words the tap stands for.
    return null;
  }

  /**
   * TF1 F2: a typed yes to the card the assistant just showed is that card's Confirm. The stored
   * offer's own input is written, as a tap writes it, so the model can't ask again with the details
   * re-spelled (a new offer each time, and nothing ever saved). Anything but a plain yes, or a yes
   * to a message that didn't carry the card's question, goes to the agent as before.
   */
  async typedYes(turn: ChatTurn): Promise<TapDecision | null> {
    if (turn.tap || !this.consent || !(turn.text ?? '').trim()) return null;
    const conversationId = turn.conversationId ?? '';
    if (!conversationId) return null;
    const offer = await this.consent.current(turn.chatbot.id, conversationId);
    if (!offer?.input || !offer.card) return null;
    // FIX-14DEC (P9): "yes cancel" is a yes to "Shall I cancel…?".
    if (!isPlainYes(turn.text, offerAction(offer))) return null;
    // The assistant's last message (on WhatsApp the history already ends with this one).
    const previous =
      [...(turn.history ?? [])].reverse().find((m) => m.role === 'assistant')
        ?.content ?? null;
    if (!questionShown(previous, offer.questions)) return null;
    return this.confirm(
      turn,
      offer,
      replyLanguageOf(turn.text ?? '', turn.language),
    );
  }

  /**
   * Good Bots phase 5: a Helpful or Not helpful tap rates the conversation's latest reply that
   * asked for it (the buttons' token is issued before their reply is stored, so it can't name the
   * message). Stored like the chat page's thumbs (`answer-feedback.sql.ts`); tapping the other
   * button afterwards changes the rating. Try it's test chat stores nothing. A failure is only
   * logged: the thanks still goes.
   */
  private async rate(turn: ChatTurn, claims: ActionClaims): Promise<void> {
    const conversationId = turn.conversationId ?? '';
    const rating = claims.rating;
    if (
      !this.dataSource ||
      (rating !== 'up' && rating !== 'down') ||
      !turn.contactId ||
      !conversationId ||
      isPreviewConversation(conversationId)
    ) {
      return;
    }
    const channel = turn.channel?.type === 'whatsapp' ? 'whatsapp' : 'web';
    try {
      const rows = (await this.dataSource.query(
        `SELECT m.id, m.handled_by, m.retrieval_meta
           FROM chatbot_messages m
           JOIN chatbot_conversations c ON c.id = m.conversation_id
          WHERE m.conversation_id = $1 AND c.chatbot_id = $2
            AND m.direction = 'outbound'
          ORDER BY m."createdAt" DESC
          LIMIT ${RATE_LOOKBACK}`,
        [conversationId, turn.chatbot.id],
      )) as {
        id: string;
        handled_by: string | null;
        retrieval_meta: Record<string, unknown> | null;
      }[];
      const rated = rows.find((row) =>
        asksFeedback(turn.chatbot.settings, channel, {
          handledBy: row.handled_by ?? '',
          sessionEnded: sessionEndedIn(row.retrieval_meta),
        }),
      );
      if (!rated) return;
      await this.dataSource.query(FEEDBACK_UPSERT, [
        rated.id,
        turn.chatbot.id,
        conversationId,
        rating,
        null,
        null,
      ]);
    } catch (error) {
      // The rating is extra: the person still gets the thanks.
      this.logger.warn(
        `Could not store a rating tap: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  /** A chip that completes a waiting write: its card next (no model), else the agent answers. */
  private async propose(
    turn: ChatTurn,
    fill: { tool: string; input: Record<string, string | number> },
  ): Promise<TapDecision | null> {
    const conversationId = turn.conversationId ?? '';
    const out = await this.gateway.proposeWrite(
      {
        chatbotId: turn.chatbot.id,
        conversationId,
        contactId: turn.contactId ?? null,
      },
      fill.tool,
      fill.input,
    );
    const question = (out.result as { question?: string } | undefined)
      ?.question;
    if (out.ok || out.error !== 'needs_confirmation' || !question) return null;
    return {
      handledBy: WaHandledBy.TAP,
      body: question,
      agent: {
        runtime: AgentRuntimeUsed.V2,
        runId: out.runId,
        conversationId,
        trace: [],
      },
    };
  }

  private async confirm(
    turn: ChatTurn,
    offer: WriteOffer,
    language: ReplyLanguage,
  ): Promise<TapDecision> {
    const words = TAP_REPLY[language];
    const conversationId = turn.conversationId ?? '';
    const contactId = turn.contactId ?? null;
    const outcome = await this.gateway.confirmOffer(
      { chatbotId: turn.chatbot.id, conversationId, contactId },
      offer,
    );
    const runId = tapRunIdFor(offer.id);
    if (outcome.ok) {
      const passage = (
        outcome.result.passages as { record_id?: string }[] | undefined
      )?.[0];
      const card = offer.card!;
      const headline: CardHeadline =
        card.action === 'cancel'
          ? 'cancelled'
          : card.action === 'update'
            ? 'changed'
            : card.headline;
      const stored = passage?.record_id
        ? await this.listTools.confirmation(
            turn.chatbot.id,
            passage.record_id,
            contactId,
            runId,
            card.action,
          )
        : null;
      const shown = stored ?? card;
      const activity: AgentActivity = {
        kind: card.action,
        list: card.list,
        title: shown.title,
        ...(passage?.record_id ? { record_id: passage.record_id } : {}),
      };
      // A cancel card's own headline is "cancelled", so the list says what it was.
      const was =
        headline === 'cancelled'
          ? headlineFor(
              { key: card.list, name: card.list },
              'create',
              hasWhen(shown),
            )
          : null;
      // "Your question “…” is withdrawn" only on a list of questions, not leads or enquiries.
      const cancelledLine =
        was && (was !== 'sent' || /question/i.test(card.list))
          ? CANCELLED_LINE[language][was]
          : undefined;
      return {
        handledBy: WaHandledBy.TAP,
        body:
          was === 'callback'
            ? CALLBACK_CANCELLED_LINE[language]
            : cancelledLine
              ? fillCopy(cancelledLine, {
                  // An application or a question is named by its title, a booking by its time.
                  what:
                    was === 'application' || was === 'sent'
                      ? card.title
                      : whatOf(shown),
                })
              : [
                  fillCopy(
                    headline === 'registered' && !hasWhen(shown)
                      ? SIGNED_UP_LINE[language]
                      : DONE_LINE[language][headline],
                    { what: whatOf(shown) },
                  ),
                  // FX15 B-C9: the list's own next step, else the generic one.
                  (card.action === 'create' &&
                    shown.next_step &&
                    LIST_NEXT_STEP[language][shown.next_step]) ||
                    NEXT_STEP[language][headline],
                ]
                  .filter(Boolean)
                  .join(' '),
        agent: {
          runtime: AgentRuntimeUsed.V2,
          runId,
          conversationId,
          trace: [],
          activity: [activity],
        },
        tapDone: {
          action: card.action,
          list: shown.list,
          title: shown.title,
          headline,
          details: shown.details,
        },
      };
    }
    // The entry was taken, or a rule refused it, between the card and the tap: say so. The free
    // entries the refusal found come back as chips (`ActionPartsService`, from this tap's run).
    const result = (outcome.result ?? {}) as {
      message?: string;
      reason?: string;
      question?: string;
      passages?: { record_id?: string }[];
    };
    const ref: NonNullable<ChatbotDecision['agent']> = {
      runtime: AgentRuntimeUsed.V2,
      runId,
      conversationId,
      trace: [],
    };
    if (outcome.error === 'needs_confirmation') {
      // What would be written changed since the card (a detail filled in): a new card, asked again.
      return {
        handledBy: WaHandledBy.TAP,
        body: result.question ?? words.expired,
        agent: ref,
      };
    }
    const free = (result.passages ?? []).filter((p) => p.record_id);
    // FX1 N7: the list's own words, never the line written for the agent ("Say so plainly…").
    const reason = plainReason(result.reason ?? result.message);
    if (
      outcome.error === 'capacity_full' &&
      (!free.length || /\bfull\b/i.test(result.reason ?? ''))
    ) {
      // A place that filled up ("Jawahar Kala Kendra drive is full."): say so, then the places
      // still free as chips. A slot just taken keeps "That time was just taken." below.
      return {
        handledBy: WaHandledBy.TAP,
        body: free.length ? words.full : words.fullNone,
        agent: ref,
      };
    }
    return {
      handledBy: WaHandledBy.TAP,
      body: free.length
        ? words.taken
        : reason
          ? fillCopy(words.refused, { reason })
          : words.refusedPlain,
      agent: ref,
    };
  }
}

/**
 * How many of a conversation's latest replies a rating tap looks through for the one that asked:
 * after a reply come at most its source files and its library file.
 */
const RATE_LOOKBACK = 5;

/**
 * A refusal's reason as a person can read it, or null: never an error code, a field or option key
 * ("no_show"), or a line written for the agent ("Not done yet: ask which…").
 */
export function plainReason(message: string | null | undefined): string | null {
  const text = (message ?? '').trim();
  if (!text || !/\s/.test(text)) return null;
  if (/\b[a-z0-9]+_[a-z0-9_]+\b/i.test(text)) return null;
  if (/[{}<>]|\bask (which|the person|them)\b|^not done yet/i.test(text))
    return null;
  // FX1 N7: a line written for the agent ("Say so plainly and offer…") is never shown.
  if (
    /\bsay so plainly\b|\boffer (the free times|to change their)\b/i.test(text)
  )
    return null;
  return text;
}

/** "Sun 29 Nov 2026, 11:00, Bandra West station": the card's when and where, else its title. */
/** Whether the card says when (a shift, an event), so "registered for {when}" makes sense. */
function hasWhen(card: { details: { label: string }[] }): boolean {
  return card.details.some((d) => d.label === 'When');
}

function whatOf(card: {
  title: string;
  details: { label: string; value: string }[];
}): string {
  const when = card.details.find((d) => d.label === 'When')?.value;
  const where = card.details.find((d) => d.label === 'Where')?.value;
  return [when ?? card.title, where].filter(Boolean).join(', ');
}
