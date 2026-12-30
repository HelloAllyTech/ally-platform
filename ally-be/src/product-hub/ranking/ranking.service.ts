import { createHash } from 'crypto';
import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import type { HubAgentSettings } from '../generator/generator.constants';
import { goalSpecOf, hubAgentSettings } from '../generator/generator.rules';
import {
  GENERATOR_STORE,
  type GeneratorStorePort,
} from '../generator/generator.store';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import { resultWords } from '../outcomes/bet-result.rules';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import { RANKING_AI, type RankingAiPort } from './ranking-ai.client';
import { RANK_LIMITS, RANK_VERSION, rankScore } from './ranking.rules';
import { RANKING_STORE, type RankingStorePort } from './ranking.store';

/**
 * 12-28 (owner): keeps the strongest proposal first. Everything waiting is judged again when a
 * product owner decides something, the strategy changes, or more people raise the same thing, and
 * only what changed is sent. When the model can't be reached, the last order stays.
 */
@Injectable()
export class HubRankingService implements OnModuleDestroy {
  private going: Promise<number> | null = null;
  private timer: NodeJS.Timeout | null = null;

  private readonly logger = LoggerService.getInstance(HubRankingService.name);

  constructor(
    @Inject(RANKING_STORE) private readonly store: RankingStorePort,
    @Inject(RANKING_AI) private readonly ai: RankingAiPort,
    @Inject(GENERATOR_STORE)
    private readonly settings: Pick<GeneratorStorePort, 'settingsRaw'>,
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: Pick<StrategyLinkPort, 'statements'>,
    /** 12-30: what came of what was accepted (absent in older specs). */
    @Optional() private readonly bets?: HubBetResultsService,
  ) {}

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }

  /** After a decision: learned from in a moment, with any others made meanwhile. */
  soon(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.refresh();
    }, RANK_LIMITS.SOON_MS);
    this.timer.unref?.();
  }

  /** How many were judged. Never throws; one at a time. */
  refresh(): Promise<number> {
    this.going ??= this.judge()
      .catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_RANKING] order not updated: ${(e as Error)?.message}`,
        );
        return 0;
      })
      .finally(() => (this.going = null));
    return this.going;
  }

  private async judge(): Promise<number> {
    const s: HubAgentSettings = hubAgentSettings(
      await this.settings.settingsRaw(),
    );
    if (!s.enabled) return 0;
    const waiting = await this.store.waiting();
    if (!waiting.length) return 0;
    const results = new Map(
      ((await this.bets?.past()) ?? []).map((b) => [
        b.opportunityId,
        `${resultWords(b.result)} ${b.happened}`,
      ]),
    );
    const past = (await this.store.past()).map((d) => ({
      ...d,
      result: (d.opportunityId && results.get(d.opportunityId)) || '',
    }));
    const lanes = this.strategy
      ? goalSpecOf((await this.strategy.statements()).statements, s).lanes
      : [];
    const basis = createHash('sha256')
      .update(
        JSON.stringify([
          RANK_VERSION,
          past.map((d) => [
            d.id,
            d.accepted,
            d.reason,
            ...(d.result ? [d.result] : []),
          ]),
          lanes.map((l) => [l.id, l.statement]),
        ]),
      )
      .digest('hex')
      .slice(0, 16);
    const stale = waiting.filter(
      (w) =>
        w.rank?.basis !== basis ||
        w.rank.people !== w.people ||
        w.rank.sources !== w.sources,
    );
    let judged = 0;
    for (let i = 0; i < stale.length; i += RANK_LIMITS.BATCH) {
      const batch = stale.slice(i, i + RANK_LIMITS.BATCH);
      const answers = await this.ai.rank({
        items: batch.map((w, n) => ({
          id: String(n),
          title: w.title,
          summary: w.summary,
        })),
        lanes: lanes.map((l) => ({ id: l.id, statement: l.statement })),
        decisions: past.map((d) => ({
          title: d.title,
          summary: d.summary,
          accepted: d.accepted,
          reason: d.reason,
          ...(d.result ? { result: d.result } : {}),
        })),
      });
      for (const a of answers) {
        const row = batch[Number(a.id)];
        if (!row || !a.checked) continue;
        const like = a.like === null ? null : (past[a.like] ?? null);
        const lane = lanes.find((l) => l.id === a.laneId)?.statement;
        await this.store.save(row, {
          score: rankScore(a, row.people, row.sources, past.length),
          basis,
          people: row.people,
          sources: row.sources,
          lane: lane ? lane.slice(0, RANK_LIMITS.WORDS) : null,
          like: like && {
            title: like.title.slice(0, RANK_LIMITS.WORDS),
            accepted: like.accepted,
          },
        });
        judged += 1;
      }
    }
    if (stale.length)
      this.logger.info(
        `[PRODUCT_HUB_RANKING] judged ${judged} of ${stale.length} by ${past.length} decisions`,
      );
    return judged;
  }
}
