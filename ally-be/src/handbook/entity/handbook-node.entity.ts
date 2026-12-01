import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  HandbookNodeLevel,
  HandbookNodeStatus,
  HandbookNodeType,
} from '../enum/handbook.enum';

/**
 * A section, subsection or chapter. The id is STABLE for life: renames and moves keep it (and write
 * a slug redirect), so reader progress, bookmarks and links never break. A deleted node is
 * tombstoned, not removed.
 */
@Entity('handbook_nodes')
@Index('idx_handbook_nodes_book_parent', ['handbookId', 'parentId', 'position'])
export class HandbookNode {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId?: string | null;

  @Column({ type: 'varchar', length: 12 })
  type!: HandbookNodeType;

  @Column({ type: 'varchar', length: 160 })
  slug!: string;

  @Column({ type: 'text' })
  title!: string;

  /** Scope, what it teaches, and an explicit "not covered here" list (the anti-overlap tool). */
  @Column({ type: 'text', default: '' })
  brief!: string;

  @Column({ name: 'brief_embedding', type: 'bytea', nullable: true })
  briefEmbedding?: Buffer | null;

  @Column({ type: 'varchar', length: 12, default: HandbookNodeLevel.MIXED })
  level!: HandbookNodeLevel;

  @Column({
    name: 'prerequisite_ids',
    type: 'uuid',
    array: true,
    default: () => "'{}'",
  })
  prerequisiteIds!: string[];

  /** Reading order among siblings. Learning order, never alphabetical. */
  @Column({ type: 'int', default: 0 })
  position!: number;

  /** Admin takedown: filtered out at read time so it is instant. */
  @Column({ type: 'boolean', default: false })
  hidden!: boolean;

  @Column({ type: 'varchar', length: 12, default: HandbookNodeStatus.ACTIVE })
  status!: HandbookNodeStatus;

  /** Set when a merge tombstoned this node: the node that took its key points (redirect target). */
  @Column({ name: 'merged_into_id', type: 'uuid', nullable: true })
  mergedIntoId?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
