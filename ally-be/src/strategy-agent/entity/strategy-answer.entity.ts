import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { StrategyAnswerKind } from '../enum/strategy-agent.enum';
import type { StrategyAnswerChoice } from '../type/strategy-agent.type';

/**
 * The decision log: one row per answer, append-only (no update or delete path in the service).
 * `processedAt` is the one field written later, when the fast pass has applied the answer.
 */
@Entity('strategy_answers')
@Index('idx_strategy_answers_created', ['createdAt'])
export class StrategyAnswer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  questionId!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: StrategyAnswerKind;

  @Column({ type: 'jsonb', nullable: true })
  choice?: StrategyAnswerChoice | null;

  @Column({ type: 'text', nullable: true })
  freeText?: string | null;

  /** 0–1, from a this-vs-that card or the owner's own note. */
  @Column({ type: 'numeric', precision: 3, scale: 2, nullable: true })
  confidence?: string | null;

  /** A copy of the question and the chosen options' labels, so the log reads on its own. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  snapshot!: Record<string, unknown>;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn()
  createdAt!: Date;
}
