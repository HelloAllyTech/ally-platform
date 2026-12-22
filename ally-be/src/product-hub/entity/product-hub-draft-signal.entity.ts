import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Chunk 13g: one signal a generated draft cites (draft × signal). Every signal keeps its `source`
 * so we learn which sources help; a note's signal links the note.
 */
@Entity('product_hub_draft_signals')
@Index('idx_product_hub_draft_signals_draft', ['draftId'])
export class ProductHubDraftSignal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  draftId!: string;

  /** The agent's ref for it within the draft (claims cite it). */
  @Column({ type: 'varchar', length: 700 })
  ref!: string;

  @Column({ type: 'varchar', length: 20 })
  source!: string;

  @Column({ type: 'varchar', length: 600 })
  sourceRef!: string;

  @Column({ type: 'uuid', nullable: true })
  noteId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  seenAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  quote?: string | null;

  /** Pieces 8-9: who wrote it, when a person did, so a 👍 candidate's draft can ask them. */
  @Column({ type: 'integer', nullable: true })
  authorUserId?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
