import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { EmailReasonCode, EmailStatus } from '../constants/email-log.constants';

/** One step in an email's history. The unique key makes a redelivered event a no-op. */
@Entity('email_log_events')
@Unique('UQ_email_log_events', ['emailLogId', 'status', 'occurredAt'])
export class EmailLogEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** FK → `email_logs`, ON DELETE CASCADE (in the migration). */
  @Column({ type: 'uuid' })
  emailLogId!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: EmailStatus;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'varchar', length: 40, nullable: true })
  reasonCode!: EmailReasonCode | null;

  @Column({ type: 'text', nullable: true })
  detail!: string | null;
}
