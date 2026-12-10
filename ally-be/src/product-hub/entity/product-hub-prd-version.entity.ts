import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  PrdTrigger,
  PrdVersionStatus,
} from '../prd-document/prd-document.constants';
import type { PrdBasis, PrdDocBody } from '../prd-document/prd-document.rules';

/**
 * Chunk 10p: one pass of the PRD writer for an idea. A pass starts as `writing` (one at a time an
 * idea), and becomes `written` with the next version number, or `failed`. A written row is one
 * version of the PRD document (the Version menu lists them); failed rows keep why. Hub content:
 * database only.
 */
@Entity('product_hub_prd_versions')
@Index('idx_product_hub_prd_versions_idea', ['ideaId', 'createdAt'])
export class ProductHubPrdVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  /** 1, 2, 3… once written; null while writing and for a failed pass. */
  @Column({ type: 'int', nullable: true })
  version?: number | null;

  @Column({ type: 'varchar', length: 10, default: 'writing' })
  status!: PrdVersionStatus;

  /** What started it: a piece locking, locking again, the first open, or Retry. */
  @Column({ type: 'varchar', length: 16 })
  trigger!: PrdTrigger;

  /** The pieces whose lock started it. */
  @Column({ type: 'text', array: true, default: () => `'{}'` })
  triggerPieces!: string[];

  /** The Version menu's words: "all sections locked", "Strategy fit locked". */
  @Column({ type: 'varchar', length: 160, default: '' })
  label!: string;

  /** The locked pieces it was written from: piece key → when it locked. */
  @Column({ type: 'jsonb', default: () => `'{}'` })
  basis!: PrdBasis;

  /** The sections this pass wrote (the rest carried over from the version before). */
  @Column({ type: 'text', array: true, default: () => `'{}'` })
  sectionsWritten!: string[];

  /** The document: sections, their sources, evidence to gather and the footer counts. */
  @Column({ type: 'jsonb', nullable: true })
  body?: PrdDocBody | null;

  /** What code dropped from the writer's answer, and why (for review). */
  @Column({ type: 'jsonb', nullable: true })
  dropped?: string[] | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  model?: string | null;

  @Column({ type: 'int', default: 0 })
  calls!: number;

  @Column({ type: 'int', default: 0 })
  inputTokens!: number;

  @Column({ type: 'int', default: 0 })
  outputTokens!: number;

  @Column({ type: 'numeric', precision: 10, scale: 6, default: 0 })
  costUsd!: string;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  /** Who pressed Retry or opened it first; null for a lock. */
  @Column({ type: 'int', nullable: true })
  startedByUserId?: number | null;

  /** Who wrote this version: the Hub's writer, or a person who edited a section. */
  @Column({ type: 'varchar', length: 10, default: 'hub' })
  author!: 'hub' | 'person';

  @Column({ type: 'int', nullable: true })
  authorUserId?: number | null;

  /** A person's one line on what they changed (optional). */
  @Column({ type: 'varchar', length: 200, nullable: true })
  changeSummary?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  writtenAt?: Date | null;
}
