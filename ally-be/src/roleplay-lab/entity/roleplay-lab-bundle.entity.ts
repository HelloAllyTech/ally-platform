import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { BundleFile } from './roleplay-lab-build.entity';

export enum RoleplayLabBundleStatus {
  PUBLISHED = 'published',
  RETIRED = 'retired',
}

/**
 * One published version of a roleplay written in the Build tab: all its files
 * (code, prompts, persona, cases, results, portrait). The voice worker loads the
 * published version of a roleplay it has no code for, so a roleplay goes live
 * without a pull request or a release. At most one version per roleplay is
 * published; publishing again retires the one before (kept, to go back to).
 */
@Entity('roleplay_lab_bundles')
@Index('uq_roleplay_lab_bundles_version', ['roleplayId', 'version'], {
  unique: true,
})
@Index('uq_roleplay_lab_bundles_published', ['roleplayId'], {
  unique: true,
  where: `"status" = 'published'`,
})
export class RoleplayLabBundle {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The roleplay's id in the worker's registry (`ananya-exam-loan`). */
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  @Column({ type: 'varchar', length: 16 })
  code!: string;

  /** Its Python package name (`ananya_exam_loan`). */
  @Column({ type: 'varchar', length: 80 })
  package!: string;

  /** 1, 2, 3… per roleplay. */
  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 16 })
  status!: RoleplayLabBundleStatus;

  /** Path within the package → the file. */
  @Column({ type: 'jsonb' })
  files!: Record<string, BundleFile>;

  /** Of the files, so the worker reloads only on a change. */
  @Column({ type: 'varchar', length: 64 })
  sha256!: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes!: number;

  /** The builder's check that passed before it was published. */
  @Column({ name: 'check_report', type: 'text', nullable: true })
  checkReport!: string | null;

  @Column({ name: 'build_id', type: 'varchar', length: 16, nullable: true })
  buildId!: string | null;

  /** Who published it. Null once that user is deleted. */
  @Column({ name: 'published_by_user_id', type: 'int', nullable: true })
  publishedByUserId!: number | null;

  @CreateDateColumn({ name: 'published_at', type: 'timestamptz' })
  publishedAt!: Date;
}
