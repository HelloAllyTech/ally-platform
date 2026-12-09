import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { StrategyConflictStatus } from '../interview/interview.constants';

/**
 * Chunk 09: an idea's Strategy fit contradicts a decided statement of the Strategy Agent's model.
 * The interview files a card on the strategy owner's feed instead of arguing it, and the
 * criterion waits for the owner's answer, which comes back here as evidence. Hub content:
 * database only.
 */
@Entity('product_hub_strategy_conflicts')
@Index('idx_product_hub_strategy_conflicts_idea', ['ideaId', 'createdAt'])
export class ProductHubStrategyConflict {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({ type: 'varchar', length: 60 })
  criterionKey!: string;

  /** A `strategy_elements` id (no foreign key: the Strategy Agent's tables are not altered). */
  @Column({ type: 'uuid' })
  elementId!: string;

  @Column({ type: 'varchar', length: 120, default: '' })
  sectionTitle!: string;

  /** The statement as it read when the conflict was found. */
  @Column({ type: 'text' })
  statement!: string;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status!: StrategyConflictStatus;

  /** The card on the strategy owner's feed (`strategy_questions`), once filed. */
  @Column({ type: 'uuid', nullable: true })
  strategyQuestionId?: string | null;

  @Column({ type: 'int', nullable: true })
  strategyOwnerUserId?: number | null;

  @Column({ type: 'text', nullable: true })
  answer?: string | null;

  /** The `strategy_answers` row the answer came from. */
  @Column({ type: 'uuid', nullable: true })
  answerId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
