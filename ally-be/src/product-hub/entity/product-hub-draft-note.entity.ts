import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A note in a draft PRD's margin (revamp R6): someone selected text in an idea's draft and asked
 * the Hub about it (`hub`: the question, then the Hub's answer) or commented for people
 * (`comment`, never answered by the Hub). A reply names its note in `parentId`; a thread is
 * resolved on its first note.
 */
@Entity('product_hub_draft_notes')
@Index('idx_product_hub_draft_notes_idea', ['ideaId', 'createdAt'])
export class ProductHubDraftNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid', nullable: true })
  parentId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  pieceId?: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  quote?: string | null;

  @Column({ type: 'varchar', length: 10 })
  kind!: 'hub' | 'comment';

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  @Column({ type: 'varchar', length: 4000 })
  body!: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  hubStatus?: 'working' | 'answered' | 'failed' | null;

  @Column({ type: 'varchar', length: 4000, nullable: true })
  hubAnswer?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  hubCitations?: unknown[] | null;

  @Column({ type: 'uuid', nullable: true })
  hubRunId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  resolvedBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
