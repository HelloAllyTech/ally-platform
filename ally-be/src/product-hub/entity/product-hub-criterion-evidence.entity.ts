import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  EvidenceGrade,
  EvidenceKind,
  EvidenceRecorder,
} from '../pieces/pieces.constants';

/**
 * One piece of evidence for one criterion of one idea's piece (chunk 05, rule 5). Hub content: it
 * lives only in this table. Never changed once written, except to withdraw it (who, when, why).
 * Follows the criterion by `criterionKey`, which is stable across criteria versions.
 */
@Entity('product_hub_criterion_evidence')
@Index('idx_product_hub_criterion_evidence_idea', ['ideaId', 'createdAt'])
export class ProductHubCriterionEvidence {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'varchar', length: 60 })
  criterionKey!: string;

  /** The criteria version pinned when it was recorded. */
  @Column({ type: 'uuid' })
  criteriaSetId!: string;

  @Column({ type: 'varchar', length: 10 })
  kind!: EvidenceKind;

  @Column({ type: 'varchar', length: 12 })
  grade!: EvidenceGrade;

  /** The answer, or the quote from the source. */
  @Column({ type: 'text', nullable: true })
  quote?: string | null;

  /** Where the source is: a link, a file, a document. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  sourceRef?: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  sourceLabel?: string | null;

  /** A Hub note or idea linked to this idea as evidence (chunk 04), when that is the source. */
  @Column({ type: 'uuid', nullable: true })
  linkedIdeaId?: string | null;

  @Column({ type: 'varchar', length: 12 })
  recordedBy!: EvidenceRecorder;

  @Column({ type: 'int', nullable: true })
  recordedByUserId?: number | null;

  /** A code check's name, or the judge's model. */
  @Column({ type: 'varchar', length: 60, nullable: true })
  recordedByCheck?: string | null;

  /** False for an answer from someone who doesn't answer this criterion: kept, not counted. */
  @Column({ type: 'boolean', default: true })
  counts!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  withdrawnAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  withdrawnBy?: number | null;

  @Column({ type: 'text', nullable: true })
  withdrawnReason?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
