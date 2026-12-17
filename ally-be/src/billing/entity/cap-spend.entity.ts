import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { numericTransformer } from '../util/numeric.transformer';

export type CapSpendSubject = 'account' | 'bot' | 'conversation';
export type CapSpendPeriod = 'month' | 'quarter' | 'all';

/**
 * MESH2: spend in one cap period, shaped like `end_person_spend` (a new period is a new row). It
 * counts the cost of every call on the account, whoever pays (Ally credits or the builder's own
 * key); Ally-paid work never counts. Rebuilt nightly from `usage_events`.
 */
@Entity('cap_spend')
export class CapSpend {
  @PrimaryColumn({ type: 'varchar', length: 12, name: 'subject_type' })
  subjectType!: CapSpendSubject;

  /** The account id, the chatbot id, or the conversation id. */
  @PrimaryColumn({ type: 'varchar', length: 120, name: 'subject_id' })
  subjectId!: string;

  @PrimaryColumn({ type: 'varchar', length: 12, name: 'period_kind' })
  periodKind!: CapSpendPeriod;

  /** The period's first day; 1970-01-01 for a conversation (`all`). */
  @PrimaryColumn({ type: 'date', name: 'period_start' })
  periodStart!: string;

  @Column({ type: 'uuid', name: 'chatbot_id', nullable: true })
  chatbotId!: string | null;

  @Column({
    type: 'numeric',
    precision: 20,
    scale: 3,
    name: 'spent_micros',
    default: 0,
    transformer: numericTransformer,
  })
  spentMicros!: number;

  @Column({
    type: 'numeric',
    precision: 20,
    scale: 3,
    name: 'reserved_micros',
    default: 0,
    transformer: numericTransformer,
  })
  reservedMicros!: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
