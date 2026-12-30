import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  MetricReading,
  ReadProblem,
} from '../shelf/metric-readings.rules';

/**
 * 12-29: a metric a PRD may promise to move. The Hub agent works the new way (a shelf of three
 * one-page PRDs) while at least one is current. Hub content: database only.
 */
@Entity('product_hub_metrics')
export class ProductHubMetric {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 40, default: '' })
  unit!: string;

  /** Which way is better. */
  @Column({ type: 'varchar', length: 4, default: 'up' })
  direction!: 'up' | 'down';

  /** What it counts and where the number comes from. */
  @Column({ type: 'varchar', length: 600, default: '' })
  how!: string;

  /** The Strategy statement it measures, if any. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  goalId?: string | null;

  /** 12-30: what that statement said when it was picked, to tell when it has changed since. */
  @Column({ type: 'text', nullable: true })
  goalStatement?: string | null;

  /** 12-30: which number Ally reads by itself once a week. Null: people add its values. */
  @Column({ type: 'jsonb', nullable: true })
  reading?: MetricReading | null;

  @Column({ type: 'timestamptz', nullable: true })
  nextReadAt?: Date | null;

  /** Why the last try gave no value: `too_few` or `failed`. */
  @Column({ type: 'varchar', length: 12, nullable: true })
  readProblem?: ReadProblem | null;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
