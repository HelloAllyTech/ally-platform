import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Where one "Reorganise" stands (plan P9, story X8). In flight: queued, staging, waiting_credits,
 * comparing, ready (the review is waiting for the author), applying, failed. Finished: applied
 * (Undo open for 7 days), undone, discarded ("Keep the old version").
 */
export type KbBookRegroupState =
  | 'queued'
  | 'staging'
  | 'waiting_credits'
  | 'comparing'
  | 'ready'
  | 'applying'
  | 'applied'
  | 'undone'
  | 'discarded'
  | 'failed';

/** The states that hold the per-assistant lock (`uq_kb_book_regroups_active`). */
export const REGROUP_ACTIVE_STATES: KbBookRegroupState[] = [
  'queued',
  'staging',
  'waiting_credits',
  'comparing',
  'ready',
  'applying',
  'failed',
];

/** One document's place in a regroup. `kind: hand` is the "typed by hand" source. */
export interface KbBookRegroupDocument {
  documentId: string;
  title: string;
  kind: 'source' | 'hand';
  /** Ally pays for template documents' indexing (plan P9); everything else is the author's. */
  allyPaid: boolean;
  /** The version answering when the regroup started (it answers until the switch). */
  oldVersion: number;
  /** The staged version, once written. */
  newVersion: number | null;
  status: 'pending' | 'staged' | 'live' | 'failed' | 'undone' | 'discarded';
  chunks?: number;
  live?: number;
  indexed?: number;
  error?: string | null;
}

/** What "Reorganise" showed before it started (K4, X3). */
export interface KbBookRegroupEstimate {
  sources: number;
  passages: number;
  handPassages: number;
  chaptersNow: number;
  /** The author's share and Ally's share (template documents), in US dollars. */
  costUsd: number;
  worstCaseUsd: number;
  allyPaysUsd: number;
  minutes: number;
  questions: number;
}

/** One question of the before-and-after check, as the review shows it. */
export interface KbBookRegroupAnswer {
  declined: boolean;
  similarity: number | null;
  text: string | null;
  chapterTitle: string | null;
  documentTitle: string | null;
}

export interface KbBookRegroupReview {
  questions: number;
  fromCheckup: number;
  fromPassages: number;
  differ: number;
  declinesBefore: number;
  declinesAfter: number;
  /** The gate both sides were judged by. */
  gate: number;
  chaptersBefore: number;
  chaptersAfter: number;
  /** Up to three that answer differently, today's next to the new. */
  examples: Array<{
    question: string;
    before: KbBookRegroupAnswer;
    after: KbBookRegroupAnswer;
  }>;
  at: string;
}

/**
 * A regroup of one assistant's knowledge book (plan P9, story X8): the new chapter map is written
 * as a STAGED set beside the live one, which keeps answering; the author sees a before-and-after
 * review and switches (or keeps the old version); a switch can be undone for 7 days, after which
 * the purge removes the old set.
 */
@Entity('kb_book_regroups')
@Index('idx_kb_book_regroups_chatbot_created', ['chatbotId', 'createdAt'])
export class KbBookRegroup extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  @Column({ type: 'varchar', length: 16, default: 'queued' })
  state!: KbBookRegroupState;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  documents!: KbBookRegroupDocument[];

  /** Sources left as they are, with why (shared, held for privacy, not indexed). */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  skipped!: Array<{ documentId: string; title: string; reason: string }>;

  /** The chapters this regroup made (staged until the switch). */
  @Column({ type: 'uuid', array: true, name: 'chapter_ids', default: '{}' })
  chapterIds!: string[];

  /** The live chapters the switch archived (they come back on an Undo). */
  @Column({ type: 'uuid', array: true, name: 'old_chapter_ids', default: '{}' })
  oldChapterIds!: string[];

  @Column({ type: 'jsonb', nullable: true })
  estimate?: KbBookRegroupEstimate | null;

  @Column({ type: 'jsonb', nullable: true })
  review?: KbBookRegroupReview | null;

  /** The History operation of the switch (the Undo undoes it). */
  @Column({ type: 'uuid', name: 'operation_id', nullable: true })
  operationId?: string | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'int', name: 'started_by', nullable: true })
  startedBy?: number | null;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'heartbeat_at', nullable: true })
  heartbeatAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'staged_at', nullable: true })
  stagedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'applied_at', nullable: true })
  appliedAt?: Date | null;

  @Column({ type: 'int', name: 'applied_by', nullable: true })
  appliedBy?: number | null;

  @Column({ type: 'timestamptz', name: 'undone_at', nullable: true })
  undoneAt?: Date | null;

  @Column({ type: 'int', name: 'undone_by', nullable: true })
  undoneBy?: number | null;

  @Column({ type: 'timestamptz', name: 'discarded_at', nullable: true })
  discardedAt?: Date | null;

  @Column({ type: 'int', name: 'discarded_by', nullable: true })
  discardedBy?: number | null;
}
