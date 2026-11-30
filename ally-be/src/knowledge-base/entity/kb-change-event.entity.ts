import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** What a knowledge operation did (assistant book P2). */
export type KbChangeKind =
  | 'chunk_added'
  | 'chunk_edited'
  | 'chunk_deleted'
  /** A passage placed in another chapter (P8, the copilot's move): a new row, the same words. */
  | 'chunk_moved'
  | 'source_chaptered'
  | 'source_resynced'
  | 'source_archived'
  | 'source_removed'
  // Assistant book P7: the one-off migration moved the assistant onto the book, or back.
  | 'book_migrated'
  | 'book_migration_rolled_back'
  // Assistant book P9: an author switched to a reorganised chapter map, or undid the switch.
  | 'book_regrouped'
  | 'book_regroup_undone';

/**
 * One entry per knowledge operation on an assistant, with before and after (assistant book P2).
 * The knowledge half of the History that P4 unifies with settings changes; read in date order.
 */
@Entity('kb_change_events')
@Index('idx_kb_change_events_chatbot_at', ['chatbotId', 'createdAt'])
export class KbChangeEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  /** Who did it; null for the system (an upload's chaptering). */
  @Column({ type: 'int', name: 'user_id', nullable: true })
  userId?: number | null;

  @Column({ type: 'varchar', length: 32 })
  kind!: KbChangeKind;

  /** A plain sentence for the History. */
  @Column({ type: 'text' })
  summary!: string;

  /** Ids it touched: chunkId, documentId, chapterId. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  subject!: Record<string, any>;

  @Column({ type: 'jsonb', nullable: true })
  before?: Record<string, any> | null;

  @Column({ type: 'jsonb', nullable: true })
  after?: Record<string, any> | null;

  @CreateDateColumn()
  createdAt!: Date;
}
