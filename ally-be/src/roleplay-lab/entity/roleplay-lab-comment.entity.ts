import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Who said the words a comment is on: one side, or both when it spans turns. */
export type RoleplayLabCommentSpeaker = 'player' | 'character' | 'both';

/**
 * A comment a staff member left on words they selected in a run's saved
 * conversation, like a comment in a shared doc. The selection is kept as
 * line `seq` plus character offsets into that line's text, and the server
 * copies the words themselves into `quote`, so the comment still reads on its
 * own. Append-only, like feedback. Claude Code reads these (without names)
 * through the Lab's MCP.
 */
@Entity('roleplay_lab_comments')
@Index('idx_roleplay_lab_comments_run', ['runId', 'startSeq'])
export class RoleplayLabComment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** Who wrote it. Null once that user is deleted. */
  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  /** The selection: from `startOffset` in line `startSeq` to `endOffset` in line `endSeq`. */
  @Column({ name: 'start_seq', type: 'int' })
  startSeq!: number;

  @Column({ name: 'start_offset', type: 'int' })
  startOffset!: number;

  @Column({ name: 'end_seq', type: 'int' })
  endSeq!: number;

  @Column({ name: 'end_offset', type: 'int' })
  endOffset!: number;

  /** The selected words, copied from the stored transcript. */
  @Column({ type: 'text' })
  quote!: string;

  @Column({ type: 'varchar', length: 16 })
  speaker!: RoleplayLabCommentSpeaker;

  @Column({ type: 'text' })
  body!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
