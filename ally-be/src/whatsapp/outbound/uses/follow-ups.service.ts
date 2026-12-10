import { Injectable } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import type { ReplyLanguage } from 'src/chatbot/engine/reply-language';
import {
  endsASessionForFollowUp,
  followUpKey,
  followUpsOf,
  followUpText,
} from 'src/chatbot/follow-ups/follow-ups';
import { SendResult } from '../outbound.types';
import { OutboundSenderService } from '../send/outbound-sender.service';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Good Bots phase 5, the Follow-ups lever: when a guided session ends on WhatsApp, each of the
 * bot's check-ins is queued through the outbound engine, `delayHours` later, in the person's
 * language. Nothing else is decided here: when it is due, the engine skips it if the person wrote
 * since, opted out, is under a crisis hold or with a person; sends the text inside the 24-hour
 * window or the template outside it (to someone opted in); and moves it past quiet hours and night
 * mode. It counts as the bot's own WhatsApp use, as every engine send does.
 */
@Injectable()
export class FollowUpsService {
  private readonly logger = LoggerService.getInstance(FollowUpsService.name);

  constructor(private readonly sender: OutboundSenderService) {}

  /**
   * After a reply on WhatsApp: when it ended a session (not stopped, never a crisis reply), queue
   * the bot's check-ins. `endedBy` is the message that ended it, so each check-in is queued once
   * per session end however often this runs. A failure is logged; the reply has already gone.
   */
  async afterReply(input: {
    chatbot: { id: string; settings?: unknown };
    contactId: string;
    endedBy: string;
    decision: Parameters<typeof endsASessionForFollowUp>[0];
    language: ReplyLanguage;
    now?: Date;
  }): Promise<SendResult[]> {
    const followUps = followUpsOf(
      input.chatbot.settings as { followUps?: unknown } | null,
    );
    if (!followUps || !endsASessionForFollowUp(input.decision)) return [];
    const now = input.now ?? new Date();
    const results: SendResult[] = [];
    for (const checkIn of followUps.checkIns) {
      try {
        results.push(
          await this.sender.send({
            chatbotId: input.chatbot.id,
            contactId: input.contactId,
            purpose: 'bot_check_in',
            text: followUpText(checkIn, input.language),
            ...(checkIn.templateName
              ? {
                  template: {
                    name: checkIn.templateName,
                    language: checkIn.templateLanguage ?? 'en',
                  },
                }
              : {}),
            idempotencyKey: followUpKey(input.endedBy, checkIn.id),
            notBefore: new Date(now.getTime() + checkIn.delayHours * HOUR_MS),
          }),
        );
      } catch (error) {
        this.logger.warn(
          `Could not queue follow-up ${checkIn.id} for chatbot ${input.chatbot.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return results;
  }
}
