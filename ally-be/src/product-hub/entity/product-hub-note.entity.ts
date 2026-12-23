import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A note (12-15, owner): something a person saw, heard or thought, captured from Home's Note kind.
 * Raw material for the weekly agent that will generate Opportunities from notes in batches, so a
 * note is never edited: there is no update path. Its author may withdraw it (`withdrawnAt`), which
 * hides it and leaves its words as they were.
 */
@Entity('product_hub_notes')
@Index('IDX_product_hub_notes_author', ['authorUserId', 'createdAt'])
export class ProductHubNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Who wrote it: a person, or (later) the product PM Agent. */
  @Column({ type: 'varchar', length: 20, default: 'person' })
  source!: 'person' | 'pm_agent';

  /** Always set for a person's note. */
  @Column({ type: 'int', nullable: true })
  authorUserId?: number | null;

  @Column({ type: 'text' })
  body!: string;

  /** How the words came in. */
  @Column({ type: 'varchar', length: 10, default: 'typed' })
  input!: 'typed' | 'spoken';

  @CreateDateColumn({ type: 'timestamptz', precision: 3 })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  withdrawnAt?: Date | null;

  /**
   * 12-22: when a generator run first read this note. Once set the author can no longer withdraw
   * it. Null until its first run.
   */
  @Column({ type: 'timestamptz', nullable: true })
  readByAgentAt?: Date | null;

  /**
   * Chunk 13g: what a copied note came from (`pm_card:<id>` for a PM Agent filing), unique when
   * set, so a filing is copied in once. Null on a person's note.
   */
  @Column({ type: 'varchar', length: 200, nullable: true })
  sourceRef?: string | null;
}
