import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { QuestionStatus } from '../interview/interview.constants';

/**
 * One question card of an interview (chunk 06, HP4): asked to the idea's owner, then answered (in
 * their words), Not sure, skipped, or withdrawn when the piece locked first. At most one `asked`
 * card per idea (partial unique index): one card at a time. A `passed` card (chunk 07) is out with
 * someone else and doesn't hold the owner's interview up.
 */
@Entity('product_hub_interview_questions')
@Index('idx_product_hub_interview_questions_idea', ['ideaId', 'createdAt'])
export class ProductHubInterviewQuestion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  /** The checks (criterion keys of the pinned version) this card serves. */
  @Column({ type: 'text', array: true })
  criterionKeys!: string[];

  @Column({ type: 'varchar', length: 500 })
  text!: string;

  /** Why it's asked: the check it serves. */
  @Column({ type: 'varchar', length: 1000 })
  why!: string;

  /** What research found, or that it found nothing. */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  researchNote?: string | null;

  /** `open`, or a format from the Strategy port's registry. */
  @Column({ type: 'varchar', length: 20 })
  format!: string;

  /** Quick picks: `[{ label, consequence? }]`. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  options!: { label: string; consequence?: string }[];

  @Column({ type: 'varchar', length: 12, default: 'asked' })
  status!: QuestionStatus;

  /** The person's own words. */
  @Column({ type: 'text', nullable: true })
  answer?: string | null;

  @Column({ type: 'int', nullable: true })
  answeredByUserId?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt?: Date | null;

  /** Chunk 07: who holds a `passed` card now (Needs you). */
  @Column({ type: 'int', nullable: true })
  holderUserId?: number | null;

  /** Since when its holder has had it (reminders count from here). */
  @Column({ type: 'timestamptz', nullable: true })
  heldSince?: Date | null;

  /** When its one reminder went to the holder. */
  @Column({ type: 'timestamptz', nullable: true })
  remindedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
