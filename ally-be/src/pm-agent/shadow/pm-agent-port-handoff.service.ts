import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { AppConfigService } from 'src/config/config.service';
import { PmAgentRun } from '../entity/pm-agent-run.entity';
import { PmPortHandOff } from '../pipeline/pm-pipeline.types';
import { istMonthStart } from '../util/ist.util';
import { PmAgentShadowService } from './pm-agent-shadow.service';

/**
 * Chunk 13g G6: the switch that retires the TypeScript PM Agent in favour of its LangGraph port.
 *
 * Active only when PM_AGENT_PORT_PRIMARY=true **and** someone holds PRODUCT_HUB (the Hub must be
 * on for its notes to mean anything; CONTEXT rule 8). Then:
 *  - a PM Agent run keeps the TS run guard (enabled, one running, queue cap, monthly budget) and
 *    lane selection, and hands those lanes to the port instead of running them;
 *  - Revise now is refused (revisions are feedback on TS cards, which are no longer made);
 *  - the outbox drain pauses, so nothing more is filed to the old Roadmap (rows stay pending,
 *    and are filed as before if the switch goes off again);
 *  - the port's spend counts against the PM Agent's monthly budget.
 * Inactive, every method answers as if the class did not exist, without a query.
 */
@Injectable()
export class PmAgentPortHandOffService implements PmPortHandOff {
  constructor(
    private readonly config: AppConfigService,
    private readonly toggles: FeatureToggleService,
    private readonly shadow: PmAgentShadowService,
    private readonly dataSource: DataSource,
  ) {}

  async active(): Promise<boolean> {
    if (!this.config.pmAgentPortPrimary) return false;
    const holders = await this.toggles
      .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      .catch(() => [] as number[]);
    return holders.length > 0;
  }

  async start(run: PmAgentRun): Promise<boolean> {
    try {
      return Boolean(await this.shadow.start(run, { primary: true }));
    } catch {
      return false;
    }
  }

  /** Primary port runs this IST month: spent, plus the caps of those still running. */
  async committedUsd(now: Date): Promise<number> {
    if (!this.config.pmAgentPortPrimary) return 0;
    const rows: { usd: string | null }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(CASE WHEN "status" = 'running' THEN "capUsd" ELSE "shadowSpentUsd" END), 0) AS usd
         FROM "pm_agent_shadow_runs"
        WHERE "startedAt" >= $1 AND ("inputs"->>'primary') = 'true'`,
      [istMonthStart(now)],
    );
    return Number(rows?.[0]?.usd ?? 0) || 0;
  }
}
