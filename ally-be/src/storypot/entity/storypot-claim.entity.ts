import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** `supported`: one of the organisation's ingredients backs it. `confirmed`: a person said it is true. */
export type StorypotClaimStatus = 'waiting' | 'supported' | 'confirmed';

/**
 * A statement of fact in a video that a viewer could rely on. It either points at the
 * ingredient that supports it, or waits for an Owner or Approver to say it is true; who
 * confirmed and when is kept (rule 3). `hash` is of the claim's words, so a confirmation
 * stays with those exact words and a reworded claim has to be confirmed again.
 */
@Entity('storypot_claims')
@Index('IDX_storypot_claims_tenant_video', ['tenantId', 'videoId'])
@Index('UQ_storypot_claims_video_hash', ['videoId', 'hash'], { unique: true })
export class StorypotClaim {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ type: 'varchar', length: 64 })
  hash!: string;

  @Column({ type: 'varchar', length: 700 })
  text!: string;

  @Column({ type: 'varchar', length: 16, default: 'waiting' })
  status!: StorypotClaimStatus;

  @Column({ name: 'ingredient_id', type: 'uuid', nullable: true })
  ingredientId?: string | null;

  @Column({ name: 'confirmed_by', type: 'int', nullable: true })
  confirmedBy?: number | null;

  @Column({ name: 'confirmed_at', type: 'timestamp', nullable: true })
  confirmedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
