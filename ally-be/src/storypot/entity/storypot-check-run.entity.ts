import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** What the fact and safety check found in one version. */
export interface StorypotCheckFindings {
  claims: { text: string; ingredientId: string | null }[];
  safety: { sceneId: string | null; problem: string; blocks: boolean }[];
  topics: string[];
}

/**
 * The fact and safety check of one version of a video, kept so the same version is never
 * checked (or paid for) twice. A version never changes, so its findings never go stale.
 */
@Entity('storypot_check_runs')
@Index(
  'UQ_storypot_check_runs_video_version_mode',
  ['videoId', 'version', 'mode'],
  { unique: true },
)
export class StorypotCheckRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 8 })
  mode!: 'sample' | 'live';

  @Column({ type: 'jsonb' })
  result!: StorypotCheckFindings;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
