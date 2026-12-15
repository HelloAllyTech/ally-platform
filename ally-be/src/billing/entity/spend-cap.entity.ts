import { Column, Entity, PrimaryColumn } from 'typeorm';
import { numericTransformer } from '../util/numeric.transformer';

export type CapSubject = 'account' | 'bot';
export type CapPeriod = 'month' | 'quarter' | 'conversation';

/**
 * MESH2: one optional spending cap. Account month and quarter; bot month and the most one of the
 * bot's conversations may cost. No row: no cap. Only the account's creator sets them (D4).
 */
@Entity('spend_caps')
export class SpendCap {
  @PrimaryColumn({ type: 'varchar', length: 10, name: 'subject_type' })
  subjectType!: CapSubject;

  @PrimaryColumn({ type: 'uuid', name: 'subject_id' })
  subjectId!: string;

  @PrimaryColumn({ type: 'varchar', length: 12, name: 'period_kind' })
  periodKind!: CapPeriod;

  @Column({
    type: 'numeric',
    precision: 20,
    scale: 3,
    name: 'cap_micros',
    transformer: numericTransformer,
  })
  capMicros!: number;

  @Column({ type: 'integer', name: 'set_by', nullable: true })
  setBy!: number | null;

  @Column({ type: 'timestamp', name: 'set_at', default: () => 'now()' })
  setAt!: Date;
}
