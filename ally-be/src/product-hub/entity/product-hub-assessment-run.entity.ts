import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AssessmentRunStatus } from '../old-roadmap/old-roadmap.constants';

/**
 * One Old Roadmap dry run (chunk 03): which criteria and matrix versions it used, what it was
 * expected to cost, what it did cost, and how far it got. Re-running makes a new run; a run is
 * never edited after it ends.
 */
@Entity('product_hub_assessment_runs')
export class ProductHubAssessmentRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: AssessmentRunStatus;

  /** `{ [pieceKey]: { criteriaSetId, version } }`: the versions every item was graded against. */
  @Column({ type: 'jsonb' })
  criteriaVersions!: Record<string, { criteriaSetId: string; version: number }>;

  @Column({ type: 'int', nullable: true })
  matrixVersion?: number | null;

  /** The model the run resolved to when it started. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  model?: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 4 })
  capUsd!: string;

  @Column({ type: 'numeric', precision: 10, scale: 4 })
  estimateUsd!: string;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  @Column({ type: 'int', default: 0 })
  itemCount!: number;

  /** Items to be graded (ideas and Opportunities, less end-person text). */
  @Column({ type: 'int', default: 0 })
  toGradeCount!: number;

  @Column({ type: 'int', default: 0 })
  gradedCount!: number;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'int' })
  startedBy!: number;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
