import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numericTransformer } from '../util/numeric.transformer';

/**
 * FX2 D3: an account's monthly renewal. On `next_run_on` the free balance is topped back up to
 * `topUpToMicros` (a `renewal` grant of the difference; nothing when it is already there). The day
 * of the month falls back to the month's last day (31 → 30 Apr, 28/29 Feb). One per account; an
 * Ally admin can stop it.
 */
@Entity('credit_renewals')
export class CreditRenewal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'account_id', unique: true })
  accountId!: string;

  @Column({
    type: 'numeric',
    precision: 20,
    scale: 3,
    name: 'top_up_to_micros',
    transformer: numericTransformer,
  })
  topUpToMicros!: number;

  @Column({ type: 'int', name: 'day_of_month' })
  dayOfMonth!: number;

  @Column({ type: 'date', name: 'next_run_on' })
  nextRunOn!: string;

  @Column({ type: 'date', name: 'last_run_on', nullable: true })
  lastRunOn!: string | null;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @Column({ type: 'text' })
  note!: string;

  @Column({ type: 'int', name: 'created_by', nullable: true })
  createdBy!: number | null;

  @Column({ type: 'timestamp', name: 'stopped_at', nullable: true })
  stoppedAt!: Date | null;

  @Column({ type: 'int', name: 'stopped_by', nullable: true })
  stoppedBy!: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
