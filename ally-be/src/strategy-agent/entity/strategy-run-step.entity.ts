import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** One step of a run: its tool calls, model calls and cost, for the audit trail (spec §5.2). */
@Entity('strategy_run_steps')
@Index('idx_strategy_run_steps_run', ['runId', 'createdAt'])
export class StrategyRunStep {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  runId!: string;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: string;

  /** Tool calls (name, input, ok, summary) and model calls (model, tokens, cost). */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  log!: Record<string, unknown>[];

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
