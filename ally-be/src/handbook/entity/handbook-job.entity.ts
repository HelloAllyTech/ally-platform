import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HandbookJobStatus, HandbookJobType } from '../enum/handbook.enum';

/**
 * Durable work queue. NOT an in-process drain: the assistant-book migration used `void drain()`
 * and a deploy mid-run stranded the rest as `queued`. A row here is claimed with a lease
 * (`FOR UPDATE SKIP LOCKED`), so a restart, or a second instance, just picks up where it stopped.
 */
@Entity('handbook_jobs')
@Index('idx_handbook_jobs_claim', ['status', 'runAfter'])
export class HandbookJob {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ type: 'varchar', length: 16, default: HandbookJobType.DISTIL })
  type!: HandbookJobType;

  @Column({ name: 'source_id', type: 'uuid', nullable: true })
  sourceId?: string | null;

  /** For a `generate` job: the run it executes (migration 1991121000000). */
  @Column({ name: 'run_id', type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({ type: 'varchar', length: 10, default: HandbookJobStatus.QUEUED })
  status!: HandbookJobStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ name: 'run_after', type: 'timestamptz', default: () => 'now()' })
  runAfter!: Date;

  @Column({ name: 'lease_until', type: 'timestamptz', nullable: true })
  leaseUntil?: Date | null;

  @Column({
    name: 'last_error_code',
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  lastErrorCode?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
