import { Injectable, Logger } from '@nestjs/common';
import { ReadinessService } from '../../bot-draft/home/readiness/readiness';
import { UsageQueryService } from '../../billing/usage/usage-query';
import { ChatbotService } from '../../chatbot/service/chatbot.service';
import { CrossBotScopeService } from './cross-bot-scope';
import type { BotOverview, CopilotAcrossDeps } from './my-bots-tool';

/**
 * AF3-M: the cross-bot reads, through the screens' own services as the signed-in person (the
 * gateway sets them before a tool runs): the bots list for counts and waiting, the go-live gate
 * for what is left, the usage records for spend. Each read is scoped by `CrossBotScopeService`
 * first; this service never widens it.
 */
@Injectable()
export class CopilotAcross implements CopilotAcrossDeps {
  private readonly logger = new Logger(CopilotAcross.name);

  constructor(
    private readonly scopes: CrossBotScopeService,
    private readonly chatbots: ChatbotService,
    private readonly readiness: ReadinessService,
    private readonly usage: UsageQueryService,
  ) {}

  scope(userId: number, homeBotId: string) {
    return this.scopes.scope(userId, homeBotId);
  }

  async overview(
    userId: number,
    ids: string[],
    usageIds: string[],
  ): Promise<BotOverview[]> {
    if (!ids.length) return [];
    // The bots list's own read (members only, as the signed-in person), narrowed to the scope.
    const listed = (await this.chatbots.list()).filter((b) =>
      ids.includes(b.id),
    );
    return Promise.all(
      listed.map(async (b) => {
        const ready = await this.readiness.get(b.id).catch((error) => {
          this.logger.warn(
            `[COPILOT_ACROSS] readiness failed: ${String(error).slice(0, 120)}`,
          );
          return null;
        });
        let usageUsd: number | null = null;
        if (usageIds.includes(b.id)) {
          const figure = await this.usage
            .usage({
              chatbotId: b.id,
              viewerUserId: userId,
              creatorUserId: userId,
            })
            .catch(() => null);
          usageUsd =
            figure?.amounts === 'shown' && figure.botMicros != null
              ? figure.botMicros / 1_000_000
              : null;
        }
        return {
          id: b.id,
          name: b.name,
          status: b.status,
          messages: b.stats.messages,
          people: b.stats.people,
          answered: b.stats.answered,
          declined: b.stats.declined,
          open_unanswered: b.stats.openUnanswered,
          waiting_for_person: b.waitingForPerson,
          last_message_at: b.stats.lastMessageAt
            ? new Date(b.stats.lastMessageAt).toISOString()
            : null,
          left_to_do: ready ? ready.leftToDo : null,
          can_go_live: ready ? ready.canGoLive : null,
          usage_usd: usageUsd,
        };
      }),
    );
  }
}
