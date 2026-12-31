import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { Storyboard } from '../storyboard/types';
import type { StorypotVersionSource } from '../storypot.constants';

/**
 * One numbered version of a video's storyboard. Written once and never changed: an edit, an
 * undo and a roll-back each add a new row. That is what keeps an approved version exactly as
 * it was approved (rule 8).
 */
@Entity('storypot_video_versions')
@Unique('UQ_storypot_video_versions_video_version', ['videoId', 'version'])
@Index('IDX_storypot_video_versions_tenant_video', ['tenantId', 'videoId'])
export class StorypotVideoVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ type: 'int' })
  version!: number;

  /** Checked by `validateStoryboard` before it is saved. Data only. */
  @Column({ type: 'jsonb' })
  storyboard!: Storyboard;

  /** What changed, in a few words, for the list of versions. */
  @Column({ type: 'varchar', length: 300, default: '' })
  note!: string;

  @Column({ type: 'varchar', length: 16 })
  source!: StorypotVersionSource;

  /**
   * The earliest version with this same content. A normal edit points at itself; an undo or a
   * roll-back points at the version it brought back. Undo uses it to know where to go next.
   */
  @Column({ name: 'same_as_version', type: 'int' })
  sameAsVersion!: number;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
