import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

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

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
