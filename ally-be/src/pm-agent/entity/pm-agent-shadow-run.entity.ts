import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

export enum PmShadowStatus {
  RUNNING = 'running',
  FINISHED = 'finished',
  FAILED = 'failed',
}

/**
 * One shadow run of the PM Agent's LangGraph port (chunk 13g G2) beside one finished TypeScript
 * run (`tsRunId`, unique: a TS run is shadowed at most once, and the insert is the claim).
 *
 * Holds both outputs and their comparison. Nothing here is read by the PM Agent, the Roadmap or
 * the Hub: it exists to decide whether the port matches before G6 retires the TS pipeline.
 */
@Entity('pm_agent_shadow_runs')
@Index('idx_pm_agent_shadow_runs_status', ['status'])
export class PmAgentShadowRun extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  tsRunId!: string;

  @Column({ type: 'varchar', length: 16, default: PmShadowStatus.RUNNING })
  status!: PmShadowStatus;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  capUsd!: string;

  /** The TS run's own spend, copied when the shadow starts. */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  tsSpentUsd!: string;

  /** What the port spent, as ally-ai priced it. */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  shadowSpentUsd!: string;

  /** What the shadow was given: lanes, slots, counts (never the prompt text itself). */
  @Column({ type: 'jsonb', nullable: true })
  inputs?: Record<string, unknown> | null;

  /** The TS run's findings: the cards it created, as the comparison reads them. */
  @Column({ type: 'jsonb', nullable: true })
  tsFindings?: Record<string, unknown>[] | null;

  /** The port's findings: ranked, after its gate and critic. */
  @Column({ type: 'jsonb', nullable: true })
  shadowFindings?: Record<string, unknown>[] | null;

  /** The port's funnel and per-lane log (counts, outcomes, costs). */
  @Column({ type: 'jsonb', nullable: true })
  shadowLog?: Record<string, unknown> | null;

  /** The comparison: code matching here plus the judge's pairing from ally-ai. */
  @Column({ type: 'jsonb', nullable: true })
  comparison?: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;
}
