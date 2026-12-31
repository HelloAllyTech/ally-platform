import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * What an Owner or Approver confirmed: this exact made video, at this time, to the accounts
 * and with the captions in `storypot_share_posts`. Also the record of who shared what, where
 * and when. Never edited: changing anything means cancelling it and confirming a new one.
 */
@Entity('storypot_shares')
@Index('IDX_storypot_shares_tenant_video', [
  'tenantId',
  'videoId',
  'confirmedAt',
])
export class StorypotShare {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  /** The approved version that was shared. */
  @Column({ type: 'int' })
  version!: number;

  /** The made video that goes out: one finished render job, never re-made. */
  @Column({ name: 'render_job_id', type: 'uuid' })
  renderJobId!: string;

  @Column({ type: 'varchar', length: 16, default: 'confirmed' })
  status!: 'confirmed' | 'cancelled';

  /** Null: share now. */
  @Column({ name: 'scheduled_for', type: 'timestamp', nullable: true })
  scheduledFor?: Date | null;

  @Column({ name: 'confirmed_by', type: 'int' })
  confirmedBy!: number;

  @Column({ name: 'confirmed_at', type: 'timestamp', default: () => 'now()' })
  confirmedAt!: Date;

  @Column({ name: 'cancelled_by', type: 'int', nullable: true })
  cancelledBy?: number | null;

  @Column({ name: 'cancelled_at', type: 'timestamp', nullable: true })
  cancelledAt?: Date | null;

  /** `person`, `video_edited`, `account_removed` or `stopped`. */
  @Column({
    name: 'cancel_reason',
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  cancelReason?: string | null;
}
