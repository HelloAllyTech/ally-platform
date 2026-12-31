import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CourseChatRole = 'learner' | 'ally';

/**
 * Ally's small activities around a reading. `simpler` and `example` are asked
 * for with a chip; `think_first` is Ally's question before a reading;
 * `check_in` is her question after one and `check_answer` the learner's
 * answer to it with her reply.
 */
export const COURSE_CHAT_KINDS = [
  'simpler',
  'example',
  'think_first',
  'check_in',
  'check_answer',
] as const;
export type CourseChatKind = (typeof COURSE_CHAT_KINDS)[number];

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

  /** NULL for a typed question and its answer; otherwise which activity this was. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  kind!: CourseChatKind | null;

  @CreateDateColumn()
  createdAt!: Date;
}
