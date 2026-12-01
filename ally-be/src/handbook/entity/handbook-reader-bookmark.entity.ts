import { CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/** A chapter a reader saved. Theirs alone; erased with the user (FK cascade). */
@Entity('handbook_reader_bookmarks')
@Index('idx_handbook_reader_bookmarks_node', ['nodeId'])
export class HandbookReaderBookmark {
  @PrimaryColumn({ name: 'user_id', type: 'int' })
  userId!: number;

  @PrimaryColumn({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
