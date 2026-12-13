import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Feedback a staff member left on a Lab run. Append-only: a second note is a
 * second row, so nothing anyone said is lost. Claude Code reads these (without
 * names) through the Lab's MCP to improve the roleplay's code.
 */
@Entity('roleplay_lab_feedback')
@Index('idx_roleplay_lab_feedback_run', ['runId', 'createdAt'])
export class RoleplayLabFeedback {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** Who wrote it. Null once that user is deleted. */
  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  /** 1–5: how good the roleplay was, overall. Optional. */
  @Column({ type: 'smallint', nullable: true })
  rating!: number | null;

  @Column({ name: 'what_worked', type: 'text', default: '' })
  whatWorked!: string;

  @Column({ name: 'what_to_change', type: 'text', default: '' })
  whatToChange!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
