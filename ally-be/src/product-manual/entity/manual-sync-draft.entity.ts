import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type ManualSyncDraftKind = 'replace' | 'insert_after' | 'new_page';
export type ManualSyncDraftStatus = 'shadow' | 'applied' | 'rejected';

/** What a draft changes. Exact text, so applying later re-checks it against the page as it is then. */
export type ManualSyncDraftOp =
  | { type: 'replace'; oldText: string; newText: string }
  | { type: 'insert_after'; afterText: string; newText: string }
  | {
      type: 'new_page';
      title: string;
      summary: string;
      body: string;
      parentSlug: string | null;
    };

/** An edit the sync agent would make for one commit. In shadow mode it stays a draft; no page changes. */
@Entity('manual_sync_drafts')
export class ManualSyncDraft {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('idx_manual_sync_drafts_event')
  @Column({ name: 'event_id', type: 'uuid' })
  eventId!: string;

  @Column({ type: 'varchar', length: 12 })
  kind!: ManualSyncDraftKind;

  @Column({ name: 'page_slug', type: 'varchar', length: 120 })
  pageSlug!: string;

  @Column({ type: 'jsonb' })
  op!: ManualSyncDraftOp;

  @Column({ type: 'text', default: '' })
  reason!: string;

  /** Verbatim diff lines (checked in code) that back the edit. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  evidence!: string[];

  @Column({ type: 'varchar', length: 10, default: 'shadow' })
  status!: ManualSyncDraftStatus;

  /** The revision an applied draft became. */
  @Column({ name: 'applied_revision_id', type: 'uuid', nullable: true })
  appliedRevisionId?: string | null;

  /** Why a draft was rejected (the passage changed, a guard refused it, or staff said no). */
  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
