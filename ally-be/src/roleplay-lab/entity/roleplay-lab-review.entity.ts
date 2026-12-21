import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BundleFile } from './roleplay-lab-build.entity';

/** Where a review is: waiting in the queue, or decided. */
export enum RoleplayLabReviewStatus {
  WAITING = 'waiting',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

/**
 * A build's roleplay sent for review: the exact files that passed the
 * builder's check, frozen when it was sent, so what a reviewer approves is what
 * was tested. Approving publishes those files and signs off their story
 * version; rejecting reopens the build, sends the reason into its chat and
 * records it as a failure in the wisdom store. At most one review per build
 * waits at a time. Not multi-tenant: the Lab is staff-only.
 */
@Entity('roleplay_lab_reviews')
@Index('idx_roleplay_lab_reviews_status', ['status', 'submittedAt'])
@Index('uq_roleplay_lab_reviews_waiting', ['buildId'], {
  unique: true,
  where: `"status" = 'waiting'`,
})
export class RoleplayLabReview {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'build_id', type: 'varchar', length: 16 })
  buildId!: string;

  /** The roleplay's id in the worker's registry (`ravi-angry-driver`). */
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  @Column({ type: 'varchar', length: 16 })
  code!: string;

  /** Its Python package name (`ravi_angry_driver`). */
  @Column({ type: 'varchar', length: 80 })
  package!: string;

  /** The roleplay's own title, from its manifest, else the build's. */
  @Column({ type: 'varchar', length: 120 })
  title!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: RoleplayLabReviewStatus;

  /** Path within the package → the file, as it passed the check. */
  @Column({ type: 'jsonb' })
  files!: Record<string, BundleFile>;

  @Column({ type: 'varchar', length: 64 })
  sha256!: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes!: number;

  @Column({ name: 'check_report', type: 'text', nullable: true })
  checkReport!: string | null;

  /** What the build had cost when it was sent. */
  @Column({
    name: 'cost_usd',
    type: 'numeric',
    precision: 10,
    scale: 4,
    default: 0,
  })
  costUsd!: string;

  @Column({ name: 'submitted_by_user_id', type: 'int', nullable: true })
  submittedByUserId!: number | null;

  @Column({ name: 'submitted_by', type: 'varchar', length: 255 })
  submittedBy!: string;

  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt!: Date;

  @Column({ name: 'decided_by_user_id', type: 'int', nullable: true })
  decidedByUserId!: number | null;

  @Column({ name: 'decided_by', type: 'varchar', length: 255, nullable: true })
  decidedBy!: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  /** Why it was sent back. */
  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  /** The failure kind the reviewer picked (FAILURE_KINDS). */
  @Column({ name: 'failure_kind', type: 'varchar', length: 32, nullable: true })
  failureKind!: string | null;

  /** The published version approving it made. */
  @Column({ name: 'bundle_version', type: 'int', nullable: true })
  bundleVersion!: number | null;
}
