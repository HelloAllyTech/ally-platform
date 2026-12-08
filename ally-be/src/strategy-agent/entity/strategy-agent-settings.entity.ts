import { Column, Entity, PrimaryColumn } from 'typeorm';
import type {
  StrategyTargetFocus,
  StrategyTargetRecommendation,
} from '../type/strategy-agent.type';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  StrategyEngines,
  StrategyModelChoices,
} from '../type/strategy-agent.type';

/**
 * The Strategy Agent's singleton settings row (id = 1, CHECK in the migration). Platform-wide:
 * there is one strategy for all of Ally (decision D2), so no tenantId.
 */
@Entity('strategy_agent_settings')
export class StrategyAgentSettings extends BaseWithoutTenantEntity {
  @PrimaryColumn({ type: 'int', default: 1 })
  id!: number;

  /** USD per IST calendar month (decision D6). */
  @Column({ type: 'numeric', precision: 10, scale: 2, default: 200 })
  monthlyBudgetUsd!: string;

  /** role → { provider?, model }; absent role = the prompt row in Skills Store, else the tier. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  models!: StrategyModelChoices;

  @Column({ type: 'int', default: 5 })
  answersPerDeepPass!: number;

  /** Hour of the nightly deep pass, IST (0–23). */
  @Column({ type: 'int', default: 2 })
  nightlyHourIst!: number;

  /** IST weekday of drift watch and lessons, 0 = Sunday … 6 = Saturday. */
  @Column({ type: 'int', default: 1 })
  driftWeekday!: number;

  @Column({ type: 'int', default: 1 })
  digestWeekday!: number;

  @Column({ type: 'int', default: 9 })
  digestHourIst!: number;

  /** Days after which a decided element returns as a "Still true?" card. */
  @Column({ type: 'int', default: 90 })
  recheckDays!: number;

  @Column({ type: 'boolean', default: false })
  paused!: boolean;

  /** Answers since the last deep pass; the deep pass runs at answersPerDeepPass. */
  @Column({ type: 'int', default: 0 })
  answersSinceDeepPass!: number;

  /**
   * The owner's user id: whoever last acted with the STRATEGY_AGENT toggle. Background tools
   * that need a user (the roadmap search checks a Roadmap role) act as this person.
   */
  @Column({ type: 'int', nullable: true })
  ownerUserId?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  discoveryCompletedAt?: Date | null;

  /** IST dates the scheduled jobs last claimed (once per day / weekday). */
  @Column({ type: 'date', nullable: true })
  lastNightlyDate?: string | null;

  @Column({ type: 'date', nullable: true })
  lastDriftDate?: string | null;

  @Column({ type: 'date', nullable: true })
  lastDigestDate?: string | null;

  /** The latest document version the owner has seen, for "changed since you last looked". */
  @Column({ type: 'int', nullable: true })
  ownerSeenVersion?: number | null;

  /**
   * The engine switch of the LangGraph port (port chunk 15): run kind → `be` (in-process) or `ai`
   * (LangGraph in ally-ai). A kind missing here runs on `be`. Flipped kind by kind, only after
   * that kind's evals pass.
   */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  engines!: StrategyEngines;

  /** Target organisations (chunk 12): the share of the monthly limit research may use. */
  @Column({ type: 'numeric', precision: 4, scale: 2, default: 0.25 })
  targetResearchShare!: string;

  /** The segment the owner chose to research first; null until they pick one. */
  @Column({ type: 'jsonb', nullable: true })
  targetFocus?: StrategyTargetFocus | null;

  /** The agent's suggested first segment, with its reason, written after each sort. */
  @Column({ type: 'jsonb', nullable: true })
  targetRecommendation?: StrategyTargetRecommendation | null;

  @Column({ type: 'int', nullable: true })
  updatedBy?: number | null;
}
