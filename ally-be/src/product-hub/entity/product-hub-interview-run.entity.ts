import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  InterviewPass,
  InterviewRunStatus,
  InterviewTrigger,
} from '../interview/interview.constants';

/**
 * One Idea agent run on one piece (chunk 06, HP4): a deep pass (research first) or a fast pass
 * (after an answer). Holds what research found, so later grading can quote it, and the run's
 * spend and steps. At most one `running` run per idea (partial unique index).
 */
@Entity('product_hub_interview_runs')
@Index('idx_product_hub_interview_runs_idea', ['ideaId', 'createdAt'])
export class ProductHubInterviewRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'varchar', length: 8 })
  pass!: InterviewPass;

  @Column({ type: 'varchar', length: 12 })
  trigger!: InterviewTrigger;

  @Column({ type: 'varchar', length: 16, default: 'running' })
  status!: InterviewRunStatus;

  @Column({ type: 'int', nullable: true })
  startedByUserId?: number | null;

  @Column({ type: 'numeric', precision: 10, scale: 4 })
  capUsd!: string;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  /** Findings research recorded: `{ id, criterionKey, text, sourceLabel, sourceRef, outcome }`. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  research!: Record<string, unknown>[];

  /** ally-ai's step records (name, status, ms, cost, model). Never inputs or outputs. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  steps!: Record<string, unknown>[];

  /** The gateway's call log for this run (tool, outcome, reason, ms). */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  toolCalls!: Record<string, unknown>[];

  /**
   * Board I: one plain line per research step, written by code as each tool call starts and ends
   * (`research-steps.ts`): `{ id, tool, source, status, label, detail, at, endedAt }`. Counts,
   * item codes and page titles only. Null on runs from before it existed.
   */
  @Column({ type: 'jsonb', nullable: true })
  researchSteps?: Record<string, unknown>[] | null;

  @Column({ type: 'jsonb', nullable: true })
  outcome?: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
