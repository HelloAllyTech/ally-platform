import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HandbookSourceStatus } from '../enum/handbook.enum';

/**
 * One uploaded document, as NON-IDENTIFYING metadata only (plans/book-ai §5a).
 *
 * Deliberately absent: the filename (never sent to the server), the embedded title / author /
 * publisher (never read), the file, and any of its text. Staff recognise a document by its label
 * (`Document 014`), page count, date and an optional alias they type themselves.
 */
@Entity('handbook_sources')
@Index('idx_handbook_sources_book_status', ['handbookId', 'status'])
export class HandbookSource {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  /** Per-book sequence behind the `Document 014` label. Never reused, even after a removal. */
  @Column({ name: 'label_no', type: 'int' })
  labelNo!: number;

  @Column({ name: 'file_type', type: 'varchar', length: 8 })
  fileType!: string;

  @Column({ name: 'size_bytes', type: 'bigint', default: 0 })
  sizeBytes!: string;

  @Column({ type: 'int', nullable: true })
  pages?: number | null;

  /** Optional private code staff type (admin-only, never public, never sent to a model). */
  @Column({ type: 'varchar', length: 80, nullable: true })
  alias?: string | null;

  /** File-byte hash, for duplicate detection only. Reveals neither name nor content. */
  @Column({ type: 'char', length: 64, nullable: true })
  sha256?: string | null;

  @Column({
    type: 'varchar',
    length: 12,
    default: HandbookSourceStatus.UPLOADING,
  })
  status!: HandbookSourceStatus;

  /** A fixed `HandbookErrorCode`, never an exception message. */
  @Column({ name: 'error_code', type: 'varchar', length: 40, nullable: true })
  errorCode?: string | null;

  /** For a duplicate: the label number it duplicates. */
  @Column({ name: 'duplicate_of_label', type: 'int', nullable: true })
  duplicateOfLabel?: number | null;

  @Column({ name: 'note_count', type: 'int', default: 0 })
  noteCount!: number;

  @Column({ name: 'tokens_in', type: 'int', default: 0 })
  tokensIn!: number;

  @Column({ name: 'tokens_out', type: 'int', default: 0 })
  tokensOut!: number;

  /** Random object key while the file exists. Null once it has been deleted. */
  @Column({ name: 'temp_key', type: 'varchar', length: 255, nullable: true })
  tempKey?: string | null;

  /**
   * The version live when an update first considered this document: its key points are in a
   * chapter, or deliberately left waiting in the orphan pool (they are then in no
   * `handbook_node_notes` row, and are never deleted). Null = no finished update has looked at it
   * yet, which is the only "pending" state.
   */
  @Column({ name: 'included_in_version', type: 'uuid', nullable: true })
  includedInVersion?: string | null;

  @Column({ name: 'uploaded_by', type: 'int', nullable: true })
  uploadedBy?: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
