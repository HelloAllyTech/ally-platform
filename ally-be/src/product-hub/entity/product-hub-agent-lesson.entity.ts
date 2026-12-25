import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  LessonChanged,
  LessonFrom,
  LessonStatus,
} from '../generator/ask.constants';

/**
 * 12-25: one thing the Hub agent learned about writing a proposal. The short active list goes to
 * its drafter every run and shows in Settings › Agent. `removed` is a person's, `retired` the
 * agent's own; the words of both are never learned again. Never a fact about a person, organisation or user.
 */
@Entity('product_hub_agent_lessons')
@Index('idx_product_hub_agent_lessons_status', ['status', 'updatedAt'])
export class ProductHubAgentLesson {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 240 })
  text!: string;

  @Column({ type: 'varchar', length: 12 })
  source!: LessonFrom;

  @Column({ type: 'uuid', nullable: true })
  draftId?: string | null;

  @Column({ type: 'varchar', length: 12, default: 'active' })
  status!: LessonStatus;

  @Column({ type: 'int', nullable: true })
  removedBy?: number | null;

  /** When a run last looked at how it does; null until it was compared with the others. */
  @Column({ type: 'timestamptz', nullable: true })
  lookedAt?: Date | null;

  /** A person put it back: the agent never changes it again. */
  @Column({ type: 'boolean', default: false })
  pinned!: boolean;

  /** Why the agent took it off the list or gave it other words (`replacedById`). */
  @Column({ type: 'jsonb', nullable: true })
  change?: LessonChanged | null;

  @Column({ type: 'uuid', nullable: true })
  replacedById?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
