import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { StorypotPlatform } from '../social/social-adapter';

/**
 * The one-time value that protects an OAuth callback. Only its hash is stored. It belongs to
 * one person in one organisation for one platform, lasts ten minutes and works once.
 */
@Entity('storypot_oauth_states')
export class StorypotOauthState {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'state_hash', type: 'varchar', length: 64, unique: true })
  stateHash!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'user_id', type: 'int' })
  userId!: number;

  @Column({ type: 'varchar', length: 16 })
  platform!: StorypotPlatform;

  @Column({ name: 'expires_at', type: 'timestamp' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamp', nullable: true })
  usedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
