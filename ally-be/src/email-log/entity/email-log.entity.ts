import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { EmailReasonCode, EmailStatus } from '../constants/email-log.constants';

/**
 * One email to one recipient, with its latest status. Never holds the body:
 * bodies carry sign-in codes, links and passwords.
 *
 * No tenant: an email address can belong to several organisations, and many
 * emails (alerts, digests) belong to none. The screen is platform-only.
 */
@Entity('email_logs')
@Index('IDX_email_logs_created_at', ['createdAt'])
@Index('IDX_email_logs_message_id', ['messageId'])
export class EmailLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The provider's id, shared by every recipient of one send. Null when the send failed. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  messageId!: string | null;

  /** The address, or `***@domain` when the sender asked for it to be masked. */
  @Column({ type: 'varchar', length: 320 })
  recipient!: string;

  @Column({ type: 'boolean', default: false })
  recipientMasked!: boolean;

  /**
   * Matches a delivery event to this row without keeping a masked address.
   * Salted with the message id, so it links nothing across emails.
   */
  @Column({ type: 'char', length: 64, nullable: true })
  recipientKey!: string | null;

  /** Null for a masked recipient: those subjects can name the person. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  subject!: string | null;

  @Column({ type: 'varchar', length: 100 })
  purpose!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: EmailStatus;

  /** `EMAIL_STATUS_RANK` of `status`, so an update can refuse to go backwards and a sort can use it. */
  @Column({ type: 'smallint' })
  statusRank!: number;

  @Column({ type: 'timestamptz' })
  statusAt!: Date;

  @Column({ type: 'varchar', length: 40, nullable: true })
  reasonCode!: EmailReasonCode | null;

  /** The mail server's or provider's own words, with addresses removed. */
  @Column({ type: 'text', nullable: true })
  detail!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
