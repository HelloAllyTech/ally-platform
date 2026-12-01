import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { OutboundNumberService } from './outbound-number.service';
import { MessageTemplatesService } from './templates/message-templates.service';
import { OutboundSenderService } from './send/outbound-sender.service';
import { FirstUsesService } from './uses/first-uses.service';

/**
 * WA-B: the outbound background jobs. The scheduler's runner holds a Postgres advisory lock per
 * interval, so none of these runs twice across replicas.
 *
 * - every minute: due sends (and sends whose outcome was lost marked uncertain);
 * - every 15 minutes: tomorrow's reminders and callback follow-ups (each keyed, so once only);
 * - daily: sync every connected account's templates (the webhook keeps them current between).
 */
@Injectable()
export class OutboundJobsService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(OutboundJobsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly numbers: OutboundNumberService,
    private readonly templates: MessageTemplatesService,
    private readonly sender: OutboundSenderService,
    private readonly firstUses: FirstUsesService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      '1min',
      'whatsapp-outbound-sends',
      async () => {
        await this.sender.runDue();
      },
    );
    scheduledTaskRegistry.register('15min', 'whatsapp-reminders', async () => {
      await this.firstUses.runReminders();
      await this.firstUses.runCallbackFollowUps();
    });
    scheduledTaskRegistry.register('daily', 'whatsapp-template-sync', () =>
      this.syncAllTemplates(),
    );
  }

  /** One sync per business account; a failing account is logged and the rest go on. */
  async syncAllTemplates(): Promise<void> {
    const bots: { chatbot_id: string }[] = await this.dataSource.query(
      `SELECT DISTINCT c.chatbot_id
         FROM connectors c
         JOIN wa_business_numbers n ON n.connector_id = c.id AND n."deletedAt" IS NULL
        WHERE c.type = 'whatsapp' AND c."deletedAt" IS NULL AND c.chatbot_id IS NOT NULL`,
    );
    const done = new Set<string>();
    for (const { chatbot_id } of bots) {
      try {
        const number = await this.numbers.forChatbot(chatbot_id);
        if (!number || done.has(number.wabaId)) continue;
        done.add(number.wabaId);
        await this.templates.syncNumber(number);
      } catch (error) {
        this.logger.warn(
          `[WA-B] template sync failed for one account: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
  }
}
