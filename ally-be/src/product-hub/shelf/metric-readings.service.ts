import { Inject, Injectable } from '@nestjs/common';
import { EffectivenessAnalyticsService } from 'src/analytics/service/effectiveness-analytics.service';
import { RoleplaySessionCostAnalyticsService } from 'src/analytics/service/roleplay-session-cost-analytics.service';
import { CustomerStatisticsRepository } from 'src/analytics/repository/customer-statistics.repository';
import { CostReportService } from 'src/billing/service/cost-report.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  READ,
  tidy,
  weeksBefore,
  type MetricReading,
  type ReadProblem,
} from './metric-readings.rules';
import {
  METRIC_READINGS_STORE,
  type MetricReadingsStorePort,
} from './metric-readings.store';
import { istToday } from './metrics.rules';
import { METRICS_STORE, type MetricsStorePort } from './metrics.store';

const DAY_MS = 86_400_000;

/**
 * 12-30 (owner: metrics are kept current without anyone typing them in): a metric set to be read by
 * Ally gets a value once a week, worked out the same way each time, so a PRD's result compares like
 * with like [FP-2268]. Counts only, no model, so it runs whether or not the agent is on.
 */
@Injectable()
export class HubMetricReadingsService {
  private readonly logger = LoggerService.getInstance(
    HubMetricReadingsService.name,
  );

  constructor(
    @Inject(METRIC_READINGS_STORE)
    private readonly store: MetricReadingsStorePort,
    @Inject(METRICS_STORE)
    private readonly metrics: Pick<MetricsStorePort, 'addValue'>,
    private readonly effectiveness: EffectivenessAnalyticsService,
    private readonly practiceCost: RoleplaySessionCostAnalyticsService,
    private readonly customers: CustomerStatisticsRepository,
    private readonly costs: CostReportService,
  ) {}

  async advance(now = new Date()): Promise<number> {
    const due = await this.store.claimDue(now);
    for (const m of due) await this.read(m.id, m.reading, now);
    return due.length;
  }

  /** One read. Never throws: a break is shown on the metric and tried again the next day. */
  async read(id: string, reading: MetricReading, now = new Date()) {
    let problem: ReadProblem | null = null;
    try {
      const value = await this.valueOf(reading, now);
      if (value === null || !Number.isFinite(value)) problem = 'too_few';
      else
        await this.metrics.addValue(
          id,
          { value: tidy(value), measuredOn: istToday(now) },
          null,
        );
    } catch (e) {
      problem = 'failed';
      this.logger.warn(
        `[PRODUCT_HUB_METRICS] ${reading.key} not read: ${(e as Error)?.message}`,
      );
    }
    await this.store.done(id, now, problem);
  }

  /**
   * Who a value counts and how each stands, in words: counts and averages, no names. '' when there is
   * nothing to add, or it can't be read: a PRD is written without it.
   */
  async madeOf(r: MetricReading, now = new Date()): Promise<string> {
    try {
      if (r.key === 'practice_rating') {
        const orgs = await this.ratedOrgs(now);
        return orgs.length
          ? `The plain average of ${orgs.length} organisations, each counted once: ${orgs
              .sort((a, b) => b.average - a.average)
              .map((o) => `${o.average.toFixed(1)} (${o.ratings} ratings)`)
              .join(
                ', ',
              )}. One organisation rising by 1 moves it by ${(1 / orgs.length).toFixed(2)}.`
          : '';
      }
      if (r.key === 'learners_improving') {
        const { trend } = await this.effectiveness.getFunnel({});
        return trend.classifiable
          ? `${trend.improving} of ${trend.classifiable} learners. One more learner moves it by ${(100 / trend.classifiable).toFixed(1)} points.`
          : '';
      }
      if (r.key === 'active_orgs')
        return 'A plain count of organisations: a change inside one that already counts does not move it.';
      return '';
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_METRICS] ${r.key}: what it is made of was not read: ${(e as Error)?.message}`,
      );
      return '';
    }
  }

  private async ratedOrgs(now: Date) {
    const since = (days: number) => new Date(+now - days * DAY_MS);
    return (await this.customers.getExtras(since(28), since(READ.RATING_DAYS)))
      .filter(
        (o) =>
          o.ratingsCount90d >= READ.RATINGS_MIN && o.ratingsAverage90d !== null,
      )
      .map((o) => ({
        average: o.ratingsAverage90d!,
        ratings: o.ratingsCount90d,
      }));
  }

  /** Null: too few people or uses to say. */
  private async valueOf(r: MetricReading, now: Date): Promise<number | null> {
    const since = (days: number) => new Date(+now - days * DAY_MS);
    switch (r.key) {
      case 'active_orgs':
        return this.store.activeOrgs({
          share: r.share!,
          people: r.people!,
          weeks: r.weeks!,
          ...weeksBefore(now, r.of!),
        });
      case 'learners_improving':
        return (await this.effectiveness.getFunnel({})).trend.improvingPct;
      case 'practice_rating': {
        const averages = (await this.ratedOrgs(now)).map((o) => o.average);
        return averages.length
          ? averages.reduce((a, b) => a + b, 0) / averages.length
          : null;
      }
      case 'practice_cost': {
        const { overall } = await this.practiceCost.getRoleplaySessionCost({
          range: '30d',
        });
        return overall.sessions >= READ.USES_MIN
          ? overall.costPerSessionUsd
          : null;
      }
      case 'bot_chat_cost': {
        const unit = await this.costs.perUnit({
          from: since(READ.WINDOW_DAYS),
          to: now,
        });
        return unit.customerConversations >= READ.USES_MIN
          ? unit.costPerConversation
          : null;
      }
    }
  }
}
