import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  HandbookFeedbackKind,
  HandbookFeedbackStatus,
} from '../enum/handbook.enum';

/**
 * A reader's note on a chapter. Deliberately carries NO user id and NO IP address: readers are
 * anonymous, and free text can hold personal details, so it is capped at 500 characters.
 */
@Entity('handbook_feedback')
@Index('idx_handbook_feedback_book_status', [
  'handbookId',
  'status',
  'createdAt',
])
export class HandbookFeedback {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ type: 'int' })
  revision!: number;

  @Column({ type: 'varchar', length: 10 })
  kind!: HandbookFeedbackKind;

  @Column({ type: 'varchar', length: 500, nullable: true })
  text?: string | null;

  @Column({ type: 'varchar', length: 10, default: HandbookFeedbackStatus.NEW })
  status!: HandbookFeedbackStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
