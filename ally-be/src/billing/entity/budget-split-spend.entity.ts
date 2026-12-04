import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { numericTransformer } from '../util/numeric.transformer';

/**
 * CR4: what one invited person (bucket = their end person's id) or the pool (bucket = `pool`) has
 * spent and holds from one budget row. A share is worked out from these rows and the "Who can use
 * it" list each time (`budget-split.ts`); nothing about the share itself is stored. Rebuilt nightly
 * from `usage_events.splitBucket` and live reservations.
 */
@Entity('budget_split_spend')
export class BudgetSplitSpend {
  @PrimaryColumn({ type: 'uuid', name: 'budget_id' })
  budgetId!: string;

  @PrimaryColumn({ type: 'varchar', length: 40 })
  bucket!: string;

  @Column({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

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
