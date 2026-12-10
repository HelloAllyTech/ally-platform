import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { BetDecisionStatus } from '../interview/interview.constants';

/**
 * A Strategy fit check the idea's owner answered "worth doing outside the strategy bets": no
 * strategy statement can be its source, so the Hub's product owner decides in Needs you. While
 * `open` the check is held (not asked again). Accepting records a code-check source; declining
 * withdraws the owner's answer evidence. Hub content: database only.
 */
@Entity('product_hub_bet_decisions')
@Index('idx_product_hub_bet_decisions_idea', ['ideaId', 'createdAt'])
export class ProductHubBetDecision {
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

  @Column({ type: 'varchar', length: 12, default: 'open' })
  status!: BetDecisionStatus;

  /** The Hub product owner the card went to (`product_hub_settings.productOwnerUserId`). */
  @Column({ type: 'int', nullable: true })
  deciderUserId?: number | null;

  /** The idea owner's reason, as their met answer quoted it. */
  @Column({ type: 'text' })
  reason!: string;

  /** The answer evidence a decline withdraws. */
  @Column({ type: 'uuid', array: true, default: () => `'{}'` })
  answerEvidenceIds!: string[];

  @Column({ type: 'int', nullable: true })
  decidedByUserId?: number | null;

  /** The decider's note (a decline's reason). */
  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  /** When its one Needs you reminder went to the decider (chunk 07's rule; null: not yet). */
  @Column({ type: 'timestamptz', nullable: true })
  remindedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
