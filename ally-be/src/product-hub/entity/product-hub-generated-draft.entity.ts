import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { GeneratedDraftState } from '../generator/generator.constants';

/**
 * Chunk 13g (plan.md HP12): an Opportunity the Hub agent proposed: a draft PRD with a two-sentence
 * summary and questions. `asking` while its questions wait on people, `with_owner` once it went to
 * the product owners (an `agent` row in `product_hub_owner_decisions`), then `accepted` (linked to
 * the Opportunity it became) or `rejected` (never reopened). `dropped`: the gate refused it, with
 * the reason. Hub content (rule 1).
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

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
