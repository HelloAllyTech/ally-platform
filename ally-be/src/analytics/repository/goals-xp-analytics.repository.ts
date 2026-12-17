import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { excludeTestTenants } from '../util/test-tenant.util';
import { AnalyticsXpGoal } from '../entity/analytics-xp-goal.entity';
import { XpBucketGrain, XpGoalGrain } from '../dto/goals-xp-analytics.dto';

export interface ActualXpRow {
  periodStart: string;
  actualXp: number;
}

@Injectable()
export class GoalsXpAnalyticsRepository {
  constructor(private readonly dataSource: DataSource) {}

  /** XP earned per period, from the same ledger as xp-growth. Test tenants excluded. */
  async getActualXpByPeriod(
    grain: XpBucketGrain,
    start: Date,
    endExclusive: Date,
  ): Promise<ActualXpRow[]> {
    const rows = await this.dataSource.query(
      `
      SELECT to_char(date_trunc($1, e."awardedOn"), 'YYYY-MM-DD') AS "periodStart",
             COALESCE(SUM(e."xp"), 0)::bigint AS "actualXp"
      FROM xp_events e
      WHERE e."awardedOn" >= $2 AND e."awardedOn" < $3
        AND ${excludeTestTenants('e."tenant_id"')}
      GROUP BY 1
      ORDER BY 1
      `,
      [grain, start, endExclusive],
    );

    return (rows as { periodStart: string; actualXp: string }[]).map((r) => ({
      periodStart: r.periodStart,
      actualXp: Number(r.actualXp) || 0,
    }));
  }

  /** Every goal row for a grain, keyed by periodStart (yyyy-mm-dd). Table is small — read whole. */
  async getGoalsByGrain(grain: XpGoalGrain): Promise<Map<string, number>> {
    const rows = await this.dataSource
      .getRepository(AnalyticsXpGoal)
      .find({ where: { grain } });
    return new Map(rows.map((r) => [r.periodStart, Number(r.targetXp)]));
  }

  /**
   * Creates or replaces the goal for one (grain, periodStart). Returns the
   * target it replaced, or null when the period had none. Read and write share
   * a transaction so `previousTargetXp` is the value actually overwritten.
   */
  async upsertGoal(
    grain: XpGoalGrain,
    periodStart: string,
    targetXp: number,
  ): Promise<{ previousTargetXp: number | null }> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(AnalyticsXpGoal);
      const existing = await repo.findOne({ where: { grain, periodStart } });
      if (existing) {
        const previousTargetXp = Number(existing.targetXp);
        existing.targetXp = targetXp;
        await repo.save(existing);
        return { previousTargetXp };
      }
      await repo.save(repo.create({ grain, periodStart, targetXp }));
      return { previousTargetXp: null };
    });
  }
}
