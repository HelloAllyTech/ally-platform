import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Where one assistant stands in the one-off book migration (plan P7). */
export type KbBookMigrationState =
  | 'queued'
  | 'running'
  | 'migrated'
  | 'failed'
  | 'rolled_back';

/** One document's place in it. */
export interface KbBookMigrationDocument {
  documentId: string;
  title: string;
  /** The version that answered before the migration (kept for the rollback). */
  oldVersion: number;
  /** The book version, once staging has written it. */
  newVersion: number | null;
  status: 'pending' | 'staged' | 'live' | 'failed' | 'rolled_back';
  chunks?: number;
  live?: number;
  indexed?: number;
  error?: string | null;
}

/**
 * The one-off job that moves an existing assistant onto the knowledge book (plan P7, story X1),
 * one row per assistant: Ally's cost, staff-triggered, resumable, reversible.
 *
 * `documents` is the plan and the progress: each in-scope document's old version (which keeps
 * answering until the cutover, and comes back on a rollback) and its staged book version.
 * `chapterIds` are the chapters this job created, archived on a rollback. `sizing` is what the job
 * measured before it started (passages, model calls, tokens and the estimated cost).
 */
@Entity('kb_book_migrations')
export class KbBookMigration extends BaseWithoutTenantEntity {
  @PrimaryColumn({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  @Column({ type: 'varchar', length: 16, default: 'queued' })
  state!: KbBookMigrationState;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  documents!: KbBookMigrationDocument[];

  @Column({ type: 'uuid', array: true, name: 'chapter_ids', default: '{}' })
  chapterIds!: string[];

  @Column({ type: 'jsonb', nullable: true })
  sizing?: Record<string, unknown> | null;

  /** Documents left out, with why (held for privacy, not indexed, shared, typed by hand). */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  skipped!: Array<{ documentId: string; title: string; reason: string }>;

  @Column({ type: 'int', name: 'notes_seeded', default: 0 })
  notesSeeded!: number;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'int', name: 'started_by', nullable: true })
  startedBy?: number | null;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt?: Date | null;

  /** Touched after every document; a run whose heartbeat is stale can be taken over. */
  @Column({ type: 'timestamptz', name: 'heartbeat_at', nullable: true })
  heartbeatAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'migrated_at', nullable: true })
  migratedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'rolled_back_at', nullable: true })
  rolledBackAt?: Date | null;

  @Column({ type: 'int', name: 'rolled_back_by', nullable: true })
  rolledBackBy?: number | null;
}
