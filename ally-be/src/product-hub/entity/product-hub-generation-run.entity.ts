import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  GenerationRunStatus,
  GenerationTrigger,
} from '../generator/generator.constants';

/**
 * Chunk 13g (plan.md HP12): one run of the weekly Opportunity generator, on the schedule or Run
 * now. ally-be reserves its cap (`capUsd`), packs its inputs and writes this row before ally-ai
 * starts; `submit_drafts` (or the stale sweep) finishes it. `inputRefs` and `seenRefs` are what
 * the gate checks every cited note, person and source against. Hub content (rule 1).
 */
@Entity('product_hub_generation_runs')
@Index('idx_product_hub_generation_runs_started', ['startedAt'])
export class ProductHubGenerationRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 10 })
  trigger!: GenerationTrigger;

  /** The IST Monday a scheduled run is for; unique among scheduled runs. */
  @Column({ type: 'date', nullable: true })
  scheduledFor?: string | null;

  /** Who pressed Run now. */
  @Column({ type: 'int', nullable: true })
  requestedBy?: number | null;

  @Column({ type: 'varchar', length: 10, default: 'running' })
  status!: GenerationRunStatus;

  @Column({ type: 'varchar', length: 60, nullable: true })
  stopReason?: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  capUsd!: string;

  /** What the agent reported spending (null until it finishes). */
  @Column({ type: 'numeric', precision: 10, scale: 4, nullable: true })
  spendUsd?: string | null;

  /** What ally-be's own tools spent for the run (web search). */
  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  toolSpendUsd!: string;

  @Column({ type: 'int', default: 0 })
  maxDrafts!: number;

  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  inputCounts!: Record<string, number>;

  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  inputRefs!: Record<string, unknown>;

  /** Source refs a gateway tool returned in this run. */
  @Column({ type: 'text', array: true, default: () => `'{}'` })
  seenRefs!: string[];

  /** The Settings › Hub agent values the run used. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  settings!: Record<string, unknown>;

  @Column({ type: 'jsonb', nullable: true })
  report?: Record<string, unknown> | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
