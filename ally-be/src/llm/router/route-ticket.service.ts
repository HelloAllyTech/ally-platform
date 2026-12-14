import { Injectable } from '@nestjs/common';
import { usageContext } from 'src/billing/context/usage-context';
import { LoggerService } from 'src/logger/logger.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import { allowedModelsFor, isAllowedOwnModel } from './openrouter-model';
import { builderMayChoose, ROUTER_TABLE } from './router-table.constants';
import { PrivacyLevel, RouteTicket } from './router.types';

/** The header ally-ai's router reads. */
export const ROUTE_TICKET_HEADER = 'X-Ally-Route';

/**
 * MESH1: the route ticket ally-be sends with every request to ally-ai, so
 * ally-ai's router obeys the bot's privacy level, model choice and the switches
 * without ever looking a bot up itself.
 *
 * Nothing is sent while the router is off (or no job is switched on), so
 * ally-ai takes today's path. The ticket carries no key and no text.
 */
@Injectable()
export class RouteTicketService {
  private readonly logger = LoggerService.getInstance(RouteTicketService.name);

  constructor(private readonly settings: ModelRouterSettingsService) {}

  async ticket(chatbotId?: string | null): Promise<RouteTicket | null> {
    if (!this.settings.enabled()) return null;
    const jobsOn = this.settings.jobsOn();
    const aiJobs = ROUTER_TABLE.filter(
      (job) =>
        job.runtime === 'ally-ai' &&
        job.path === 'openrouter' &&
        jobsOn.has(job.id),
    );
    if (!aiJobs.length) return null;

    const bot = await this.settings.bot(
      chatbotId ?? usageContext.current()?.chatbotId ?? null,
    );
    const models: Record<string, string> = {};
    if (bot?.modelChoice.mode === 'own') {
      const allowlist = allowedModelsFor(bot.accountId, bot.chatbotId);
      for (const job of aiJobs) {
        const own = bot.modelChoice.jobs?.[job.id];
        if (own && builderMayChoose(job) && isAllowedOwnModel(own, allowlist)) {
          models[job.id] = own;
        }
      }
    }
    return {
      v: 1,
      privacy: bot?.privacy ?? PrivacyLevel.STANDARD,
      ...(Object.keys(models).length ? { models } : {}),
      ...((await this.settings.sendAllDirect()) ? { direct: true } : {}),
      jobs: aiJobs.map((job) => job.id),
      language: bot?.language ?? null,
      template: bot?.template ?? null,
    };
  }

  /** The header for one request to ally-ai, or `{}` when the router routes nothing. */
  async headers(chatbotId?: string | null): Promise<Record<string, string>> {
    try {
      const ticket = await this.ticket(chatbotId);
      return ticket ? { [ROUTE_TICKET_HEADER]: JSON.stringify(ticket) } : {};
    } catch (error) {
      // No ticket means today's path in ally-ai: the safe side of a failure here.
      this.logger.warn(
        `route ticket skipped: ${error instanceof Error ? error.name : 'error'}`,
      );
      return {};
    }
  }
}
