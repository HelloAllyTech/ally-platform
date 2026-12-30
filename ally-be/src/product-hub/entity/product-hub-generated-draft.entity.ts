import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Doubt, WaitingFor } from '../generator/ask.constants';
import type { GeneratedDraftState } from '../generator/generator.constants';

/**
 * Chunk 13g (plan.md HP12): an Opportunity the Hub agent proposed: a draft PRD with a two-sentence
 * summary and questions. `asking` while its questions wait on people, `with_owner` once it went to
 * the product owners (an `agent` row in `product_hub_owner_decisions`), then `accepted` (linked to
 * the Opportunity it became) or `rejected` (never reopened). `dropped`: the gate refused it, with
 * the reason. Pieces 8-9 (12-18): a weekly run proposes one-card `candidate`s first; a 👍 one is
 * drafted (`asking`), a 👎 one is `declined`, `later` waits for a later run. Unanswered cards
 * wait (12-22), at most `candidatesPerRun` at once: one is `lapsed` only when a new card on the
 * same theme replaces it or a stronger one takes its place. Hub content (rule 1).
 */
@Entity('product_hub_generated_drafts')
@Index('idx_product_hub_generated_drafts_run', ['runId'])
@Index('idx_product_hub_generated_drafts_state', ['state', 'createdAt'])
export class ProductHubGeneratedDraft {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  runId!: string;

  @Column({ type: 'varchar', length: 120 })
  themeKey!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  /** At most two sentences. */
  @Column({ type: 'varchar', length: 600 })
  summary!: string;

  /** Section key → Markdown. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  prd!: Record<string, string>;

  /** What the product owner reads beside it: user stories, what exists, what is left out. */
  @Column({ type: 'jsonb', nullable: true })
  miniPrd?: Record<string, string[]> | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  claims!: unknown[];

  /** Its questions, with recipients, passes and answers. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  questions!: unknown[];

  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  reviewer!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 12, default: 'asking' })
  state!: GeneratedDraftState;

  @Column({ type: 'varchar', length: 400, nullable: true })
  dropReason?: string | null;

  /** Signals per source. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  signalMix!: Record<string, number>;

  @Column({ type: 'boolean', default: false })
  exploration!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  withOwnerAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  opportunityId?: string | null;

  /** Piece 12: the idea type the draft picked (its pieces are pinned on accept). */
  @Column({ type: 'uuid', nullable: true })
  typeId?: string | null;

  /** Piece 12: the Opportunity case criteria version the draft's `prd` answers, by key. */
  @Column({ type: 'uuid', nullable: true })
  caseCriteriaSetId?: string | null;

  /** Piece 8: lane, emerging or wildcard. Stored for learning, never shown to the owner. */
  @Column({ type: 'varchar', length: 12, nullable: true })
  bucket?: 'lane' | 'emerging' | 'wildcard' | null;

  /** Piece 8: the Strategy statement (a bet or measure) a lane theme serves. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  laneId?: string | null;

  /** Piece 9: a candidate's card: problem, why it matters, size, evidence line, labels, score. */
  @Column({ type: 'jsonb', nullable: true })
  card?: Record<string, unknown> | null;

  /** Piece 9: the product owner's reaction to the candidate (👍 up, 👎 down, later). */
  @Column({ type: 'varchar', length: 8, nullable: true })
  reaction?: 'up' | 'down' | 'later' | null;

  /** Piece 9: a 👎's reason, from the fixed list, and its free text. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  reactionReason?: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  reactionNote?: string | null;

  @Column({ type: 'integer', nullable: true })
  reactedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  reactedAt?: Date | null;

  /** Piece 9: the run that drafted this candidate after its 👍 (`runId` found it). */
  @Column({ type: 'uuid', nullable: true })
  draftRunId?: string | null;

  /** 12-25: in state `waiting`, what it waits for. */
  @Column({ type: 'jsonb', nullable: true })
  waiting?: WaitingFor | null;

  /** 12-25: the doubts it reached the product owner with, by the check that raised each. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  doubts!: Doubt[];

  /** 12-25: the lessons the agent read while writing it. */
  @Column({ type: 'uuid', array: true, default: () => `'{}'` })
  lessonIds!: string[];

  /** 12-28: what its place in Decisions was worked out from (`ranking.rules.ts`). */
  @Column({ type: 'jsonb', nullable: true })
  rank?: Record<string, unknown> | null;

  /** 12-29: the page the product owner reads first: the bet, its objection, how it is checked. */
  @Column({ type: 'jsonb', nullable: true })
  onePage?: Record<string, unknown> | null;

  /** 12-29: when it was sent to be written again, and what the product owner said (if they did). */
  @Column({ type: 'timestamptz', nullable: true })
  againAt?: Date | null;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  againComment?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
