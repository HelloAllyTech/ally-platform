import { crisisHelplines } from '../engine/crisis-helplines';
import { supportNumbers } from '../engine/support-numbers';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { isIndiaAssistant } from '../agent-tools/list-tools';
import { Chatbot } from '../entity/chatbot.entity';
import { ChatbotAccessService } from '../service/chatbot-access.service';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';
import {
  CHECK_AGAIN_DAYS,
  CRISIS_LINE_NUMBERS,
  CRISIS_NUMBERS,
  daysSince,
  dueForCheck,
} from './crisis-numbers.registry';

/** One number on the Safety screen (D1, D2). */
export interface CrisisNumberView {
  name: string;
  number: string;
  /** Ally's checked numbers, or the owner's own (`D5`: "Confirmed by you"). */
  from: 'ally' | 'owner';
  source: string | null;
  sourceUrl: string | null;
  /** ISO date it was last checked (Ally) or confirmed (owner); null when unknown. */
  lastChecked: string | null;
  /** Ally admins only (D6): days since the last check, when it's due again. */
  checkAgainDays?: number;
}

export interface CrisisNumbersView {
  numbers: CrisisNumberView[];
  /** What every support box shows: `supportNumbers`, the crisis reply's numbers. */
  line: string | null;
  checkAgainAfterDays: number;
}

/**
 * OX1 §6: the helpline numbers an assistant's crisis replies can give, with their source and
 * "last checked" date. Read-only: nothing here changes a crisis reply.
 */
import { riskPolicyV2Enabled } from '../safety/switches';

@Injectable()
export class CrisisNumbersService {
  private readonly logger = LoggerService.getInstance(
    CrisisNumbersService.name,
  );

  constructor(
    @InjectRepository(Chatbot)
    private readonly chatbots: Repository<Chatbot>,
    private readonly settings: ChatbotSettingsService,
    private readonly access: ChatbotAccessService,
  ) {}

  async forChatbot(
    chatbotId: string,
    now = new Date(),
  ): Promise<CrisisNumbersView> {
    const bot = await this.chatbots.findOne({ where: { id: chatbotId } });
    if (!bot) throw new NotFoundException('Chatbot not found');
    const settings = await this.settings.getForChatbot(bot);
    const admin = await this.access.isPlatformAdmin();
    const numbers: CrisisNumberView[] = [];
    if (isIndiaAssistant(bot.settings)) {
      // RX1: the family numbers (1098, 181, 14567) are given only while the risk policy is on.
      const given = riskPolicyV2Enabled()
        ? CRISIS_NUMBERS
        : CRISIS_LINE_NUMBERS;
      for (const entry of given) {
        const days = daysSince(entry.lastChecked, now);
        numbers.push({
          name: entry.name,
          number: entry.number,
          from: 'ally',
          source: entry.source,
          sourceUrl: entry.sourceUrl,
          lastChecked: entry.lastChecked,
          ...(admin && days >= CHECK_AGAIN_DAYS
            ? { checkAgainDays: days }
            : {}),
        });
      }
    }
    // The owner's own numbers go in crisis replies only once they confirmed them (Q4 G7).
    // FX17 B5: the crisis reply's own rule (crisisHelplines), not a copy of it.
    const own = crisisHelplines(settings);
    if (own) {
      for (const piece of own.split(/[\n,;/]+/)) {
        const text = piece.trim();
        if (!/\d{3,}/.test(text)) continue;
        numbers.push({
          name: text.replace(/[\d\s+()-]{3,}/g, ' ').trim() || text,
          number: (text.match(/\+?[\d][\d\s-]{1,}\d/) ?? [text])[0].trim(),
          from: 'owner',
          source: null,
          sourceUrl: null,
          lastChecked: settings.helplineConfirmedAt
            ? settings.helplineConfirmedAt.slice(0, 10)
            : null,
        });
      }
    }
    return {
      numbers,
      // FX17 B5: the support box's line, for every preview of the bot's page.
      line: supportNumbers(bot.settings, settings as never),
      checkAgainAfterDays: CHECK_AGAIN_DAYS,
    };
  }

  /**
   * The check job (D6): once a day, names any of Ally's numbers that is due a re-check, so an Ally
   * admin re-checks it against its source. The numbers keep working meanwhile.
   */
  @Cron('0 30 3 * * *')
  checkDue(now = new Date()): string[] {
    const due = dueForCheck(now).map(
      (entry) =>
        `${entry.name} ${entry.number} (last checked ${entry.lastChecked}, ${daysSince(entry.lastChecked, now)} days ago)`,
    );
    if (due.length) {
      this.logger.warn(
        `Crisis numbers due a re-check (every ${CHECK_AGAIN_DAYS} days): ${due.join('; ')}`,
      );
    }
    return due;
  }
}
