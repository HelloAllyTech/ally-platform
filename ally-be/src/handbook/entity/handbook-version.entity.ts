import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { HandbookVersionStatus } from '../enum/handbook.enum';

export interface HandbookVersionSummary {
  added: number;
  updated: number;
  merged: number;
  removed: number;
}

/**
 * An immutable snapshot of the whole book: its tree (`handbook_version_nodes`) plus which chapter
 * version each chapter shows. Exactly one is `published` per book; readers only ever see it.
 * Restoring an old version creates a NEW one, so numbers and revisions only go up.
 */
@Entity('handbook_versions')
@Unique('UQ_handbook_versions_number', ['handbookId', 'number'])
export class HandbookVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  @Column({ type: 'int' })
  number!: number;

  @Column({ type: 'varchar', length: 12, default: HandbookVersionStatus.DRAFT })
  status!: HandbookVersionStatus;

  @Column({
    type: 'jsonb',
    default: () => `'{"added":0,"updated":0,"merged":0,"removed":0}'`,
  })
  summary!: HandbookVersionSummary;

  @Column({ name: 'previous_version_id', type: 'uuid', nullable: true })
  previousVersionId?: string | null;

  @Column({ name: 'run_id', type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({
    name: 'cost_usd',
    type: 'numeric',
    precision: 10,
    scale: 4,
    nullable: true,
  })
  costUsd?: string | null;

  /** For a restore: the number of the version whose content this one repeats. */
  @Column({ name: 'restored_from_number', type: 'int', nullable: true })
  restoredFromNumber?: number | null;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
