import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ChangeOrigin } from '../../assistant-copilot/enum/assistant-copilot.enum';
import { ChangeEventService } from '../../assistant-copilot/service/change-event.service';
import { ReadinessService } from '../../bot-draft/home/readiness/readiness';
import { UsageQueryService } from '../../billing/usage/usage-query';
import { ChatbotService } from '../../chatbot/service/chatbot.service';
import { CrossBotScopeService } from './cross-bot-scope';
import type { BotOverview, CopilotAcrossDeps } from './my-bots-tool';
import type { ActionLogEntry } from './action-log';
import type { ScopedBot } from './cross-bot-scope';
import { openLink } from './open-links';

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
    @InjectDataSource() private readonly db: DataSource,
    @Optional() private readonly changes?: ChangeEventService,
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

  /**
   * AF3-M 4: the action log. The Copilot's changes from each bot's History (its own read, with who
   * made each one and whether Undo is on its row), and the analyses kept with each bot's thread.
   */
  async actionLog(
    userId: number,
    bots: ScopedBot[],
    limit: number,
  ): Promise<ActionLogEntry[]> {
    if (!bots.length) return [];
    const entries: ActionLogEntry[] = [];
    for (const b of bots) {
      const changes = this.changes
        ? await this.changes.history(
            b.id,
            { origin: ChangeOrigin.COPILOT, limit },
            userId,
          )
        : [];
      for (const c of changes)
        entries.push({
          kind: 'change',
          bot: b.name,
          at: c.at,
          by: c.by,
          summary: c.summary,
          state: c.state,
          undone: c.undone,
          can_undo: c.action === 'undo',
          open: openLink(b.id, 'history'),
        });
    }
    const rows: Array<{ chatbot_id: string; receipts: unknown }> =
      await this.db.query(
        `SELECT "chatbotId" AS chatbot_id, metadata->'analysisReceipts' AS receipts
           FROM assistant_copilot_sessions
          WHERE "chatbotId" = ANY($1::uuid[])`,
        [bots.map((b) => b.id)],
      );
    const receipts = rows.flatMap((r) =>
      (Array.isArray(r.receipts) ? r.receipts : []).map((x) => ({
        bot: bots.find((b) => b.id === r.chatbot_id)!,
        r: x as Record<string, any>,
      })),
    );
    const names = this.changes
      ? await this.changes.namesOf(receipts.map((x) => Number(x.r.user_id)))
      : new Map<number, string>();
    // An analysis that read a bot outside this person's scope is not theirs to see, not even by
    // the names of the bots or of what it gave (a teammate's question across more bots).
    const inScope = new Set(bots.map((b) => b.name));
    for (const { bot, r } of receipts) {
      const read: string[] = Array.isArray(r.bots)
        ? r.bots.map(String)
        : [bot.name];
      if (!read.every((n) => inScope.has(n))) continue;
      const who = Number(r.user_id);
      entries.push({
        kind: 'analysis',
        bot: bot.name,
        at: String(r.at ?? ''),
        by: who === userId ? 'You' : (names.get(who) ?? 'A teammate'),
        read_bots: read,
        datasets: (Array.isArray(r.inputs) ? r.inputs : []).map((i: any) => ({
          name: String(i.name),
          rows: Number(i.rows) || 0,
        })),
        gave: {
          numbers: Object.keys(r.outputs?.numbers ?? {}),
          tables: (r.outputs?.tables ?? []).map((t: any) => String(t.name)),
          charts: (r.outputs?.charts ?? []).map(String),
        },
        ok: r.ok !== false,
        run: String(r.run_id ?? ''),
        code_sha256: String(r.code_sha256 ?? '').slice(0, 12),
        open: openLink(bot.id, 'history'),
      });
    }
    return entries
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, limit);
  }
}
