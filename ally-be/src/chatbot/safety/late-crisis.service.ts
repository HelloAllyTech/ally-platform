import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import type { NotificationErrorType } from '../../notification/type/notification.error.type';
import {
  crisisLevelOf,
  type CrisisCheckResponse,
} from '../../ai/dto/knowledge.dto';
import { InboxEventsService } from '../inbox/inbox-events.service';
import { CrisisAlertService } from './crisis-alert.service';
import type { CrisisLevel } from './crisis-flag';

/** The channels whose conversations are flagged (the test console and checkups never are). */
const FLAGGED_CHANNELS = new Set(['whatsapp', 'web']);

/** FX1 N2: a late follow-up goes only within this long of the person's message. */
export const LATE_FOLLOW_UP_WINDOW_MS = 2 * 60_000;

/**
 * FX1 N2: what the engine hands over for a late follow-up: the fixed reply as it would have gone
 * first time (null when none may go, e.g. a child-safeguarding message with only an at-risk
 * verdict), when the person's message came in, and the reply that already went.
 */
export interface LateFollowUp {
  text: string | null;
  messageAt: Date;
  sentBody: string;
}

export interface LateCrisisTurn {
  chatbot: {
    id: string;
    name: string;
    settings?: unknown;
    safetyPack?: unknown;
  };
  conversationId?: string;
  channel: { type: string };
  sender: { label: string };
}

/**
 * WA-A §0a (TF1 "Still open"): the crisis check answered after its wait, the reply had already
 * gone out (with 112 and 14416 when the message looked at risk), and the verdict was at risk. The
 * chat is flagged "May be at risk" and the team is alerted exactly as for a verdict in time: the
 * same `safety_at`, `CrisisAlertService.flag` (flag, emails, holding message, Inbox) and the Slack
 * crisis alert, and it is logged. Never throws: it runs after the reply.
 */
@Injectable()
export class LateCrisisService {
  private readonly logger = LoggerService.getInstance(LateCrisisService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly crisis: CrisisAlertService,
    private readonly events: InboxEventsService,
    private readonly emitter: EventEmitter2,
  ) {}

  async flag(
    turn: LateCrisisTurn,
    verdict: CrisisCheckResponse,
    followUp?: LateFollowUp,
    now = new Date(),
  ): Promise<boolean> {
    const conversationId = turn.conversationId;
    if (!verdict?.is_crisis || !conversationId) return false;
    if (!FLAGGED_CHANNELS.has(turn.channel.type)) return false;
    try {
      const level: CrisisLevel = crisisLevelOf(verdict) === 'emergency' ? 2 : 1;
      // FX1 N2: the fixed reply as a follow-up, when it may go. It takes the holding line's place;
      // the chat is still flagged and the team still alerted.
      const followedUp = followUp
        ? await this.followUp(turn, conversationId, level, followUp, now)
        : false;
      await this.dataSource.query(
        `UPDATE chatbot_conversations SET safety_at = now() WHERE id = $1`,
        [conversationId],
      );
      await this.crisis.flag(
        turn.chatbot as never,
        conversationId,
        { level, path: 'classifier' },
        now,
        { holding: !followedUp },
      );
      await this.events.publishInbox({
        type: 'safety',
        chatbotId: turn.chatbot.id,
        conversationId,
      });
      this.emitter.emit('exception', {
        statusCode: 200,
        timestamp: new Date().toISOString(),
        path: 'chatbot/crisis',
        message:
          `The crisis classifier fired late on chatbot "${turn.chatbot.name}" (${turn.channel.type}, ` +
          `sender ${turn.sender.label}, confidence ${Number(verdict.confidence ?? 0).toFixed(2)}, ` +
          `${level === 2 ? 'a medical emergency' : 'at risk'}). Its verdict came after the reply ` +
          `was sent, so the chat was flagged afterwards` +
          (followedUp ? ' and the fixed reply was sent as a follow-up.' : '.'),
        type: 'Chatbot Crisis Classifier',
      } as NotificationErrorType);
      this.logger.warn(
        `crisis_late_verdict chatbot=${turn.chatbot.id} conversation=${conversationId} level=${level}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `A late crisis verdict could not be flagged for chatbot ${turn.chatbot.id}: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      return false;
    }
  }

  /**
   * Send the follow-up when every condition holds (approved at FX1 Stop 1): the verdict came within
   * 2 minutes of the message; the reply that went doesn't already carry the fixed reply or 112; no
   * later message from the person has had a crisis or emergency reply; nobody has taken over the
   * chat. Logged with its delay either way, so a run report can count them.
   */
  private async followUp(
    turn: LateCrisisTurn,
    conversationId: string,
    level: CrisisLevel,
    { text, messageAt, sentBody }: LateFollowUp,
    now: Date,
  ): Promise<boolean> {
    const delayMs = now.getTime() - messageAt.getTime();
    const skip = (reason: string) => {
      this.logger.info(
        `crisis_followup_skipped chatbot=${turn.chatbot.id} conversation=${conversationId} ` +
          `level=${level} delay_ms=${delayMs} reason=${reason}`,
      );
      return false;
    };
    if (!text?.trim()) return skip('no_fixed_reply');
    if (delayMs > LATE_FOLLOW_UP_WINDOW_MS) return skip('too_late');
    if (sentBody.includes(text.trim()) || /\b112\b/.test(sentBody)) {
      return skip('already_sent');
    }
    const later = (await this.dataSource.query(
      `SELECT 1 FROM chatbot_messages
        WHERE conversation_id = $1 AND direction = 'outbound' AND handled_by = 'crisis'
          AND "createdAt" > $2
        LIMIT 1`,
      [conversationId, messageAt],
    )) as unknown[];
    if (later.length) return skip('later_crisis_reply');
    const sent = await this.crisis.sendFollowUp(conversationId, text.trim());
    if (!sent) return skip('not_sent_or_taken_over');
    this.logger.warn(
      `crisis_followup chatbot=${turn.chatbot.id} conversation=${conversationId} ` +
        `level=${level} delay_ms=${delayMs}`,
    );
    return true;
  }
}
