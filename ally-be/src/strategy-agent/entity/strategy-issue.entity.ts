import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import {
  StrategyIssueSeverity,
  StrategyIssueStatus,
} from '../enum/strategy-agent.enum';

/** A gap, conflict or weak spot the critic or drift watch found (spec §6, §8). */
@Entity('strategy_issues')
@Index('idx_strategy_issues_status', ['status', 'severity'])
export class StrategyIssue extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** A rubric key (STRATEGY_RUBRIC) or `drift`. */
  @Column({ type: 'varchar', length: 40 })
  criterion!: string;

  @Column({ type: 'varchar', length: 10 })
  severity!: StrategyIssueSeverity;

  @Column({ type: 'text' })
  summary!: string;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  elementIds!: string[];

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  evidenceIds!: string[];

  @Column({ type: 'varchar', length: 20, default: StrategyIssueStatus.OPEN })
  status!: StrategyIssueStatus;

  /** What resolved it: an answer, an edit, a later critic pass. */
  @Column({ type: 'jsonb', nullable: true })
  resolvedBy?: Record<string, unknown> | null;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt?: Date | null;
}
