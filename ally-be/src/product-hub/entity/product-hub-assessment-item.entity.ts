import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { ProductHubRequirement } from '../constants/product-hub.constants';
import type {
  AssessmentSkipReason,
  OldRoadmapLanding,
  OldRoadmapLandingReason,
} from '../old-roadmap/old-roadmap.constants';
import type {
  PendingQuestion,
  SourceKind,
  StoredVerdict,
} from '../old-roadmap/old-roadmap.rules';

/**
 * How one old Roadmap item would come across, in one run (chunk 03). Holds a copy of what the
 * review screen shows, so a run reads the same later even after the old item changes. Nothing
 * here is written back to the Roadmap or to Hub ideas; the owner's override is the only edit.
 */
@Entity('product_hub_assessment_items')
@Index('idx_product_hub_assessment_items_run_landing', ['runId', 'landing'])
export class ProductHubAssessmentItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  runId!: string;

  /** `roadmap_opportunities.id`. No FK: the dry run never ties itself to the old tables. */
  @Column({ type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  /** The description's first line, as the board shows it. */
  @Column({ type: 'text' })
  title!: string;

  @Column({ type: 'varchar', length: 10 })
  oldType!: string;

  @Column({ type: 'varchar', length: 20 })
  oldStage!: string;

  @Column({ type: 'varchar', length: 16, nullable: true })
  oldPlanStage?: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  oldReviewState?: string | null;

  /** Who would own it: the old owner, else the filer. */
  @Column({ type: 'int', nullable: true })
  ownerUserId?: number | null;

  @Column({ type: 'varchar', length: 60 })
  typeKey!: string;

  @Column({ type: 'varchar', length: 12 })
  landing!: OldRoadmapLanding;

  @Column({ type: 'varchar', length: 30 })
  landingReason!: OldRoadmapLandingReason;

  /** Later landing rules that also matched, with a different landing. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  alsoMatched!: OldRoadmapLandingReason[];

  /** `{ [pieceKey]: requirement }` for the item's type, from the run's matrix. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  requirements!: Record<string, ProductHubRequirement>;

  @Column({ type: 'boolean', default: false })
  graded!: boolean;

  @Column({ type: 'varchar', length: 20, nullable: true })
  skipReason?: AssessmentSkipReason | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  verdicts!: StoredVerdict[];

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  pendingQuestions!: PendingQuestion[];

  /** What the item had to draw on (labels only, not the text). */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  sources!: { id: string; kind: SourceKind; label: string }[];

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  // ── The owner's review ────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 12, nullable: true })
  overrideLanding?: OldRoadmapLanding | null;

  @Column({ type: 'boolean', default: false })
  leftOut!: boolean;

  @Column({ type: 'boolean', default: false })
  looksRight!: boolean;

  @Column({ type: 'int', nullable: true })
  reviewedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
