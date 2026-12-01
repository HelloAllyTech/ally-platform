import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A "key point": one paraphrased idea taken from a document. Admin-only; no public DTO may ever
 * carry `text`, `sourceId` or an id of this table (plans/book-ai §5a, leak test in §15).
 *
 * The embedding is a unit-length float32 vector stored as bytea (pgvector is not installed on the
 * local Postgres 14 image), so cosine similarity is a dot product computed in Node.
 */
@Entity('handbook_notes')
@Index('idx_handbook_notes_book', ['handbookId'])
@Index('idx_handbook_notes_source', ['sourceId'])
export class HandbookNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ name: 'source_id', type: 'uuid' })
  sourceId!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: string;

  @Column({ type: 'text' })
  text!: string;

  @Column({ name: 'topic_hint', type: 'varchar', length: 120, default: '' })
  topicHint!: string;

  @Column({ type: 'varchar', length: 16, default: 'beginner' })
  level!: string;

  @Column({ type: 'bytea' })
  embedding!: Buffer;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
