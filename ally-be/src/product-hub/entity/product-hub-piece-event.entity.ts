import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  PieceEventActor,
  PieceEventKind,
  ProposalStatus,
} from '../pieces/pieces.constants';

/**
 * A piece's history (chunk 05): locked (by the lock rule), reopened (by a person), moved to a newer
 * criteria version, and reopening proposals from an agent, a code check or the judge, which wait
 * (`status` open) until a person accepts or declines them (rule 6).
 */
@Entity('product_hub_piece_events')
@Index('idx_product_hub_piece_events_idea', ['ideaId', 'createdAt'])
export class ProductHubPieceEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: PieceEventKind;

  @Column({ type: 'varchar', length: 12 })
  actor!: PieceEventActor;

  @Column({ type: 'int', nullable: true })
  actorUserId?: number | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  actorCheck?: string | null;

  /** Criterion keys, the reason or question, versions. */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  detail!: Record<string, unknown>;

  /** Proposals only. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  status?: ProposalStatus | null;

  @Column({ type: 'int', nullable: true })
  decidedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
