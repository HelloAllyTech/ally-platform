import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { LessonFrom, LessonStatus } from '../generator/ask.constants';

/**
 * 12-25: one thing the Hub agent learned about writing a proposal. The short active list goes to
 * its drafter every run and shows in Settings › Agent. `removed` is a person's: its words are never
 * learned again. Never a fact about a person, organisation or user.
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

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
