import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type ModelBenchStatus = 'running' | 'done' | 'failed' | 'cancelled';

/**
 * MESH1: one test bench run (Good Bots admin → Models & routing → Test bench). Which jobs,
 * routes and sets it measured, what it was expected to cost, how far it got, and its results:
 * crisis recall per language, answer and builder quality per route. Per-job time, failures and
 * cost are read from the call log by each route's `benchRunId` (`model_calls.bench_run_id`).
 *
 * Kept, so runs can be compared. Case ids and numbers only: never a message or a reply. The bench
 * never changes a mapping.
 */
@Entity('model_bench_runs')
@Index('idx_model_bench_runs_created', ['createdAt'])
export class ModelBenchRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: ModelBenchStatus;

  /** The test bot the crisis and answer sets ran on. */
  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  /** `{ jobs, candidates, sets, languages }`. */
  @Column({ type: 'jsonb' })
  config!: Record<string, unknown>;

  /** `{ calls, costUsd, upToUsd }`, as shown before it started. */
  @Column({ type: 'jsonb' })
  estimate!: Record<string, unknown>;

  /** `{ done, total, step }`. */
  @Column({ type: 'jsonb', default: () => `'{}'` })
  progress!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => `'{}'` })
  results!: Record<string, unknown>;

  /** A short reason, never a provider's message. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  error?: string | null;

  @Column({ name: 'created_by', type: 'int' })
  createdBy!: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  /** The run's heartbeat while it runs. */
  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
