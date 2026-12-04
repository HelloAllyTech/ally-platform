import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import {
  StrategyRunKind,
  StrategyRunStatus,
  StrategyRunTrigger,
} from '../enum/strategy-agent.enum';

/**
 * One durable run, made of short idempotent steps (spec §10). The checkpoint holds every
 * finished step's output, so a deploy loses at most the step in flight. A partial unique index
 * allows one running deep, discovery or drift run at a time.
 */
@Entity('strategy_runs')
@Index('idx_strategy_runs_status', ['status', 'createdAt'])
export class StrategyRun extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: StrategyRunKind;

  @Column({ type: 'varchar', length: 20 })
  trigger!: StrategyRunTrigger;

  @Column({ type: 'varchar', length: 20, default: StrategyRunStatus.PENDING })
  status!: StrategyRunStatus;

  /** What started it (an answer id, an edit id). */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  input!: Record<string, unknown>;

  /** stepName → output, for every finished step. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  checkpoint!: Record<string, unknown>;

  /** The cap reserved against the month when the run started. */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  reservedUsd!: string;

  /** Priced model spend so far (also in llm_usage). */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  spentUsd!: string;

  /**
   * Spend billed outside llm_usage (analytics_ask, web search fees). The monthly budget adds
   * it, so nothing the agent spends is invisible to the limit.
   */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  externalSpentUsd!: string;

  @Column({ type: 'int', default: 0 })
  resumes!: number;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  heartbeatAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
