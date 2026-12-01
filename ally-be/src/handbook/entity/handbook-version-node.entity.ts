import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** One node of a version's tree snapshot. Non-chapters have no chapter version. */
@Entity('handbook_version_nodes')
@Index('idx_handbook_version_nodes_chapter', ['chapterVersionId'])
export class HandbookVersionNode {
  @PrimaryColumn({ name: 'version_id', type: 'uuid' })
  versionId!: string;

  @PrimaryColumn({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId?: string | null;

  @Column({ type: 'varchar', length: 12 })
  type!: string;

  @Column({ type: 'varchar', length: 160 })
  slug!: string;

  @Column({ type: 'text' })
  title!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'varchar', length: 12, default: 'mixed' })
  level!: string;

  @Column({
    name: 'prerequisite_ids',
    type: 'uuid',
    array: true,
    default: () => "'{}'",
  })
  prerequisiteIds!: string[];

  @Column({ name: 'chapter_version_id', type: 'uuid', nullable: true })
  chapterVersionId?: string | null;
}
