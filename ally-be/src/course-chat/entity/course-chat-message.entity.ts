import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CourseChatRole = 'learner' | 'ally';

/**
 * A question the learner typed in a chat course, or Ally's answer to it. The
 * course content itself is never stored here: the chat shows it straight from
 * the course, in the learner's language, every time.
 */
@Entity('course_chat_messages')
@Index('IDX_course_chat_messages_thread', ['threadId', 'createdAt'])
export class CourseChatMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  threadId!: string;

  /** The course item the learner was on when they asked. */
  @Column({ type: 'uuid' })
  trackItemId!: string;

  @Column({ type: 'varchar', length: 8 })
  role!: CourseChatRole;

  @Column({ type: 'text' })
  text!: string;

  /** The step of the item the message was written at, so a reload puts it back in place. */
  @Column({ type: 'integer', default: 0 })
  step!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
