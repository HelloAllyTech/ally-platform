import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A request to hand over or claim a Roadmap card (its builder) or draft (its author), migration
 * `1992500000000`. The person asked accepts or declines it; a claim on a card nobody builds applies
 * at once. One pending request per subject (partial unique index). `subject`, `kind` and `status`
 * are varchar validated in code (`roadmap-transfer.types.ts`), not CHECKs. Read and written with
 * raw SQL by `RoadmapTransferService`; the entity documents the shape.
 */
@Entity('roadmap_transfers')
@Index('idx_roadmap_transfers_subject_status', ['subject', 'code', 'status'])
@Index('idx_roadmap_transfers_recipient_status', ['recipientId', 'status'])
@Index('idx_roadmap_transfers_requested_status', ['requestedBy', 'status'])
@Index('uq_roadmap_transfers_one_pending', ['subject', 'code'], {
  unique: true,
  where: `"status" = 'pending'`,
})
export class RoadmapTransfer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** `card` or `draft`. */
  @Column({ type: 'varchar', length: 8 })
  subject!: string;

  @Column({ type: 'uuid', nullable: true })
  opportunityId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  sessionId!: string | null;

  /** The card's or draft's code as stored (`OPP-0206`). */
  @Column({ type: 'varchar', length: 32 })
  code!: string;

  /** `handover` or `claim`. */
  @Column({ type: 'varchar', length: 12 })
  kind!: string;

  /** The holder when asked; null for a card nobody builds. */
  @Column({ type: 'int', nullable: true })
  fromUserId!: number | null;

  @Column({ type: 'int' })
  toUserId!: number;

  @Column({ type: 'int' })
  requestedBy!: number;

  /** Who must accept; null when it applied at once. */
  @Column({ type: 'int', nullable: true })
  recipientId!: number | null;

  /** `pending`, `accepted`, `declined`, `cancelled` or `superseded`. */
  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  @Column({ type: 'int', nullable: true })
  decidedBy!: number | null;
}
