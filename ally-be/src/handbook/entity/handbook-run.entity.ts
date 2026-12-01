import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  HandbookRunKind,
  HandbookRunPhase,
  HandbookRunStatus,
} from '../enum/handbook.enum';

export interface HandbookRunIssue {
  code: string;
  nodeId?: string;
  title?: string;
}

/**
 * One update (or first generation) of a book: a resumable state machine. A unique partial index
 * allows only one `running` run per book. A run that stops at the spending limit keeps every
 * finished chapter version; resuming reuses them.
 */
@Entity('handbook_runs')
@Index('idx_handbook_runs_book_created', ['handbookId', 'createdAt'])
export class HandbookRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ type: 'varchar', length: 8 })
  kind!: HandbookRunKind;

  @Column({ type: 'varchar', length: 12, default: HandbookRunStatus.PREVIEWED })
  status!: HandbookRunStatus;

  @Column({ type: 'varchar', length: 12, nullable: true })
  phase?: HandbookRunPhase | null;

  @Column({ type: 'jsonb', nullable: true })
  progress?: { done: number; total: number } | null;

  @Column({ type: 'jsonb', nullable: true })
  estimate?: Record<string, unknown> | null;

  /** The free preview shown before the run is confirmed (changed / added / merged / removed). */
  @Column({ type: 'jsonb', nullable: true })
  preview?: Record<string, unknown> | null;

  @Column({
    name: 'cap_usd',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  capUsd?: string | null;

  @Column({
    name: 'spent_usd',
    type: 'numeric',
    precision: 10,
    scale: 4,
    default: 0,
  })
  spentUsd!: string;

  /** Where to resume: the outline, which chapters are done. Ids only. */
  @Column({ type: 'jsonb', nullable: true })
  cursor?: Record<string, unknown> | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  issues!: HandbookRunIssue[];

  @Column({ name: 'result_version_id', type: 'uuid', nullable: true })
  resultVersionId?: string | null;

  @Column({ name: 'error_code', type: 'varchar', length: 40, nullable: true })
  errorCode?: string | null;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
