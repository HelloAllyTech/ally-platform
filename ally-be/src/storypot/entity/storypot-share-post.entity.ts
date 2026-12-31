import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { StorypotPlatform } from '../social/social-adapter';

/**
 * `unknown`: the platform did not say whether the post went out (a timeout, or the server
 * stopped mid-post). It is never tried again by itself: the platform is asked first, and if
 * it cannot say, a person decides.
 */
export type StorypotPostStatus =
  | 'waiting'
  | 'posting'
  | 'posted'
  | 'failed'
  | 'unknown'
  | 'cancelled';

/** One account's post within a share. Each is its own job. */
@Entity('storypot_share_posts')
@Index('IDX_storypot_share_posts_tenant_video', ['tenantId', 'videoId'])
@Index('IDX_storypot_share_posts_queue', ['status', 'createdAt'])
export class StorypotSharePost {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'share_id', type: 'uuid' })
  shareId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @Column({ type: 'varchar', length: 16 })
  platform!: StorypotPlatform;

  /** The caption exactly as the person confirmed it. */
  @Column({ type: 'text' })
  caption!: string;

  @Column({ type: 'varchar', length: 16, default: 'waiting' })
  status!: StorypotPostStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ name: 'claimed_at', type: 'timestamp', nullable: true })
  claimedAt?: Date | null;

  /** What the platform gave us part-way (an upload or container id), to ask about later. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  handle?: string | null;

  @Column({ name: 'external_id', type: 'varchar', length: 200, nullable: true })
  externalId?: string | null;

  @Column({ type: 'varchar', length: 600, nullable: true })
  permalink?: string | null;

  /** True when test mode handled it: nothing left Ally. */
  @Column({ type: 'boolean', default: true })
  test!: boolean;

  @Column({ name: 'error_plain', type: 'varchar', length: 300, nullable: true })
  errorPlain?: string | null;

  /** For Ally staff. Never holds a token. */
  @Column({ name: 'error_technical', type: 'text', nullable: true })
  errorTechnical?: string | null;

  @Column({ name: 'posted_at', type: 'timestamp', nullable: true })
  postedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
