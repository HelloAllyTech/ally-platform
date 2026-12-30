import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Where the learner is inside the item they are on, so a reload picks up there. */
export interface CourseChatPlace {
  /** The item the place belongs to; a place for another item is ignored. */
  itemId: string;
  /** How many steps of that item the learner has been through. */
  step: number;
}

/**
 * One learner's chat for one course. Progress is NOT kept here: the course's
 * own progress rows stay the only record of what is done. This row only
 * remembers where in the current item the conversation had got to.
 */
@Entity('course_chat_threads')
@Index(
  'UQ_course_chat_threads_learner_course',
  ['userId', 'tenantId', 'trackId'],
  {
    unique: true,
  },
)
export class CourseChatThread {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'integer' })
  userId!: number;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'uuid' })
  trackId!: string;

  @Column({ type: 'jsonb', nullable: true })
  place!: CourseChatPlace | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
