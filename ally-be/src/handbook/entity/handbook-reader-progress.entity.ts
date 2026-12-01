import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * How far a reader got in one chapter. `read_revision` 0 means opened, not finished. Theirs alone;
 * erased with the user (FK cascade).
 */
@Entity('handbook_reader_progress')
@Index('idx_handbook_reader_progress_node', ['nodeId'])
export class HandbookReaderProgress {
  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId!: number;

  @PrimaryColumn({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ name: 'read_revision', type: 'int', default: 0 })
  readRevision!: number;

  @Column({ name: 'read_at', type: 'timestamptz' })
  readAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
