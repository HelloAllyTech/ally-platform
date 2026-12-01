import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  HandbookReaderNoteKind,
  HandbookReaderNoteStatus,
} from '../enum/handbook.enum';

/**
 * A reader's highlight or note on a passage of a chapter, found again by a text-quote anchor
 * (`exact` plus the words just before and after it). The server never re-anchors: the client does,
 * against the new text, and reports back. A note is never deleted because its chapter changed.
 *
 * `exact` is a quote of the published handbook (its own words) and `body` is the reader's own
 * text, so both are personal: never logged, never in analytics, never read by an admin route.
 * Theirs alone; erased with the user (FK cascade).
 */
@Entity('handbook_reader_notes')
@Index('idx_handbook_reader_notes_owner', [
  'userId',
  'handbookId',
  'nodeId',
  'createdAt',
])
@Index('idx_handbook_reader_notes_node', ['nodeId'])
@Index('idx_handbook_reader_notes_book', ['handbookId'])
export class HandbookReaderNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'int' })
  userId!: number;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  /** The chapter revision the passage was selected on (raised when the client re-anchors). */
  @Column({ type: 'int' })
  revision!: number;

  @Column({ type: 'varchar', length: 9 })
  kind!: HandbookReaderNoteKind;

  @Column({ type: 'varchar', length: 8, default: HandbookReaderNoteStatus.OK })
  status!: HandbookReaderNoteStatus;

  @Column({ type: 'varchar', length: 300 })
  exact!: string;

  @Column({ type: 'varchar', length: 60, default: '' })
  prefix!: string;

  @Column({ type: 'varchar', length: 60, default: '' })
  suffix!: string;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  body?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
