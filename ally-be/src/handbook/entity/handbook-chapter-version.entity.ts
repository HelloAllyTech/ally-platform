import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { HandbookChangeGrade, HandbookWriteKind } from '../enum/handbook.enum';

/**
 * One written state of a chapter. `revision` only ever goes up per node (a restore creates a NEW
 * version with a higher revision), so a reader's "I read revision 4" can never be contradicted.
 * The text is the AI-written handbook itself, public once a version containing it is published.
 * `noteIds` ties it to the admin-only key points for grounding and for removing a document.
 */
@Entity('handbook_chapter_versions')
@Unique('UQ_handbook_chapter_versions_rev', ['nodeId', 'revision'])
export class HandbookChapterVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ type: 'int' })
  revision!: number;

  @Column({ type: 'text' })
  title!: string;

  /** Markdown with `:::deeper` and `:::views` fences. */
  @Column({ name: 'body_md', type: 'text' })
  bodyMd!: string;

  @Column({ name: 'in_short', type: 'text', default: '' })
  inShort!: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  takeaways!: string[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  glossary!: { term: string; definition: string }[];

  @Column({
    name: 'related_node_ids',
    type: 'uuid',
    array: true,
    default: () => "'{}'",
  })
  relatedNodeIds!: string[];

  @Column({
    name: 'note_ids',
    type: 'uuid',
    array: true,
    default: () => "'{}'",
  })
  noteIds!: string[];

  /** sha256(sorted note ids + brief + style version). Unchanged hash means zero tokens spent. */
  @Column({ name: 'input_hash', type: 'char', length: 64 })
  inputHash!: string;

  @Column({
    name: 'change_grade',
    type: 'varchar',
    length: 12,
    default: HandbookChangeGrade.NEW,
  })
  changeGrade!: HandbookChangeGrade;

  /**
   * How this version came to be: `write` (in full from all its key points), `revise` (the previous
   * text plus only the added/removed key points), `retitle` (previous text, new title, no model) or
   * `restore`. Revisions since the last `write` trigger a compaction (a clean full rewrite).
   */
  @Column({
    name: 'write_kind',
    type: 'varchar',
    length: 8,
    default: HandbookWriteKind.WRITE,
  })
  writeKind!: HandbookWriteKind;

  @Column({ name: 'what_changed', type: 'text', nullable: true })
  whatChanged?: string | null;

  @Column({ name: 'word_count', type: 'int', default: 0 })
  wordCount!: number;

  @Column({ name: 'reading_minutes', type: 'int', default: 1 })
  readingMinutes!: number;

  @Column({ name: 'created_in_run', type: 'uuid', nullable: true })
  createdInRun?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
