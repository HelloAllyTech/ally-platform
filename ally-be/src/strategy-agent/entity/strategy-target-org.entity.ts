import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetResearchStatus,
  StrategyTargetSize,
  StrategyTargetTrains,
} from '../enum/strategy-agent.enum';

export interface StrategyTargetSource {
  title: string;
  url: string;
}

/**
 * One organisation on the owner's target list (chunk 12): an organisation Ally wants as a client.
 * Organisation-level data only. Columns about people (names, emails, phones) are dropped at
 * import and never stored; every kept value passes the data fence first.
 */
@Entity('strategy_target_orgs')
@Index('idx_strategy_target_orgs_segment', ['orgType', 'region'])
export class StrategyTargetOrg {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 300 })
  name!: string;

  /** The name folded for matching duplicates (lowercase, no punctuation). */
  @Column({ type: 'varchar', length: 300 })
  nameKey!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  website?: string | null;

  /** The website's host without `www.`, for matching duplicates. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  host?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  country?: string | null;

  /** The other CSV columns kept for this row (header → value). */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  details!: Record<string, string>;

  @Column({ type: 'uuid', nullable: true })
  importId?: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  orgType?: StrategyTargetOrgType | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  region?: StrategyTargetRegion | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  sizeBand?: StrategyTargetSize | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  trainsCounsellors?: StrategyTargetTrains | null;

  /** The sorter's one line on what the organisation does. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  sortNote?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  sortedAt?: Date | null;

  /** 0–100: how well the organisation fits Ally and the current strategy. */
  @Column({ type: 'smallint', nullable: true })
  fitScore?: number | null;

  @Column({ type: 'text', nullable: true })
  fitNote?: string | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  fitSources!: StrategyTargetSource[];

  @Column({ type: 'varchar', length: 12, nullable: true })
  researchStatus?: StrategyTargetResearchStatus | null;

  @Column({ type: 'timestamptz', nullable: true })
  researchedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  researchRunId?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
