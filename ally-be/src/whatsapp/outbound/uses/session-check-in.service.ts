import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerService } from 'src/logger/logger.service';
import { OPT_IN_SWITCHES, optInSwitchOn } from 'src/chatbot/safety/switches';
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { SendResult } from '../outbound.types';
import { OutboundSenderService } from '../send/outbound-sender.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * SS1 S10: the one check-in a person asked for at the end of a guided session. Their yes is
 * recorded in the consent ledger for the `check_in` purpose only, then one message is queued
 * through the outbound engine, which still checks everything at send time (opt-out, a crisis in the
 * last 24 hours, quiet hours, the approved template, credits). Only the person (already on the
 * conversation) and the date are kept. Off unless `ASSISTANT_SESSION_CHECKIN_ENABLED` is on.
 */
@Injectable()
export class SessionCheckInService {
  private readonly logger = LoggerService.getInstance(
    SessionCheckInService.name,
  );

  constructor(
    private readonly ledger: ConsentLedgerService,
    private readonly sender: OutboundSenderService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  enabled(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.sessionCheckIn);
  }

  async schedule(input: {
    chatbotId: string;
    contactId: string;
    conversationId: string;
    sessionKey: string;
    days: number;
    templateName: string;
    templateLanguage: string;
    now?: Date;
  }): Promise<SendResult | null> {
    if (!this.enabled()) return null;
    try {
      await this.ledger.record({
        chatbotId: input.chatbotId,
        contactId: input.contactId,
        kind: 'opt_in',
        purposes: ['check_in'],
        how: 'in_chat',
        statement:
          'Said yes to one check-in message at the end of a guided session.',
      });
      const now = input.now ?? new Date();
      const days = Math.min(14, Math.max(1, Math.round(input.days)));
      return await this.sender.send({
        chatbotId: input.chatbotId,
        contactId: input.contactId,
        purpose: 'check_in',
        template: {
          name: input.templateName,
          language: input.templateLanguage,
        },
        idempotencyKey: `check_in:${input.conversationId}:${input.sessionKey}`,
        notBefore: new Date(now.getTime() + days * DAY_MS),
      });
    } catch (error) {
      this.logger.warn(
        `Could not queue the session check-in for chatbot ${input.chatbotId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }
}
