import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { MoveKind } from '../needs-you/needs-you.constants';

/**
 * Every move of a question card (chunk 07): passed by the idea's owner, passed on along a chain,
 * sent back with a reason, then answered, Not sure, skipped or withdrawn. Append-only: the card's
 * current holder is on the card (`holderUserId`); this is how it got there.
 */
@Entity('product_hub_question_moves')
@Index('idx_product_hub_question_moves_question', ['questionId', 'createdAt'])
export class ProductHubQuestionMove {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  questionId!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'varchar', length: 12 })
  kind!: MoveKind;

  @Column({ type: 'int', nullable: true })
  fromUserId?: number | null;

  @Column({ type: 'int', nullable: true })
  toUserId?: number | null;

  /** The passer's note, the reason it was sent back, or (take_back) the check taken back. */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  note?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
