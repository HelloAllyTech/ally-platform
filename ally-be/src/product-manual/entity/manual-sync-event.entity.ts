import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

export type ManualSyncStatus =
  | 'queued'
  | 'processing'
  | 'done'
  | 'failed'
  | 'skipped';
export type ManualSyncReceivedVia = 'push' | 'reconcile';

/**
 * One commit on master that the manual must account for. Rows carry the repo and sha only: no manual
 * text, and no diff (the processor fetches that from GitHub when it runs).
 */
@Entity('manual_sync_events')
@Unique('uq_manual_sync_events_repo_sha', ['repo', 'sha'])
export class ManualSyncEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  repo!: string;

  @Column({ type: 'varchar', length: 40 })
  sha!: string;

  @Index('idx_manual_sync_events_status')
  @Column({ type: 'varchar', length: 12, default: 'queued' })
  status!: ManualSyncStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError?: string | null;

  @Column({ name: 'received_via', type: 'varchar', length: 10 })
  receivedVia!: ManualSyncReceivedVia;

  /** Earliest time a retry may be claimed. */
  @Column({
    name: 'next_attempt_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  nextAttemptAt!: Date;

  @Column({ name: 'claimed_at', type: 'timestamptz', nullable: true })
  claimedAt?: Date | null;

  /** Paths the commit changed (repo paths are public). Set by the impact analysis. */
  @Column({ type: 'jsonb', nullable: true })
  files?: string[] | null;

  /** Slugs of pages whose anchors the commit touched. */
  @Column({
    name: 'affected_pages',
    type: 'text',
    array: true,
    default: () => "'{}'",
  })
  affectedPages!: string[];

  /** User-facing files no page covers: the manual may need a new page. */
  @Column({
    name: 'gap_files',
    type: 'text',
    array: true,
    default: () => "'{}'",
  })
  gapFiles!: string[];

  /** When the no-model impact analysis ran. Null = not analysed yet. */
  @Column({ name: 'impact_at', type: 'timestamptz', nullable: true })
  impactAt?: Date | null;

  /** Triage verdict: `{ userVisible, reason }`. */
  @Column({ type: 'jsonb', nullable: true })
  triage?: { userVisible: boolean; reason: string } | null;

  @Column({ name: 'triaged_at', type: 'timestamptz', nullable: true })
  triagedAt?: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt?: Date | null;
}
