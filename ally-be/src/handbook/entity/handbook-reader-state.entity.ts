import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * One signed-in reader's display settings and last-opened chapter for one book. Theirs alone:
 * every query filters on `user_id`, and the row is erased with the user (FK cascade).
 */
@Entity('handbook_reader_state')
@Index('idx_handbook_reader_state_book', ['handbookId'])
export class HandbookReaderState {
  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId!: number;

  @PrimaryColumn({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ type: 'jsonb', default: () => `'{}'` })
  prefs!: Record<string, string | number | boolean>;

  /** When the prefs were last changed on the reader's device; the newest write wins. */
  @Column({ name: 'prefs_updated_at', type: 'timestamptz', nullable: true })
  prefsUpdatedAt?: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  last?: { chapterId: string; at: string } | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
