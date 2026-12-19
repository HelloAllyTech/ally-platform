import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A decision an agent needs from a person (Decisions, the one inbox). Generic: any source posts one
 * through `DecisionCardsService.post`, and a registered resume handler carries the agent on once it
 * is answered. Hub content: database only.
 */
@Entity('product_hub_decision_cards')
@Index('UQ_product_hub_decision_cards_ref', ['source', 'externalRef'], {
  unique: true,
})
@Index('idx_product_hub_decision_cards_queue', [
  'recipientUserId',
  'status',
  'createdAt',
])
export class ProductHubDecisionCard {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 40 })
  source!: string;

  @Column({ type: 'varchar', length: 200 })
  externalRef!: string;

  @Column({ type: 'int' })
  recipientUserId!: number;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', default: '' })
  context!: string;

  @Column({ type: 'jsonb' })
  options!: unknown;

  @Column({ type: 'varchar', length: 20, default: 'pick_one' })
  format!: string;

  @Column({ type: 'jsonb', nullable: true })
  formatConfig?: unknown;

  @Column({ type: 'varchar', length: 60, nullable: true })
  recommendedKey?: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  recommendedReason?: string | null;

  @Column({ type: 'boolean', default: false })
  allowNotSure!: boolean;

  @Column({ type: 'jsonb' })
  sources!: unknown;

  @Column({ type: 'boolean', default: false })
  allowFreeText!: boolean;

  @Column({ type: 'varchar', length: 10, default: 'normal' })
  priority!: string;

  @Column({ type: 'varchar', length: 10, default: 'open' })
  status!: string;

  @Column({ type: 'jsonb', nullable: true })
  answer?: unknown;

  @Column({ type: 'int', nullable: true })
  answeredBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  skippedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  resumedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  resumeError?: string | null;

  @Column({ type: 'jsonb', default: () => `'[]'` })
  history!: unknown;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
