import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { StorypotPlatform } from '../social/social-adapter';

/**
 * One social account an organisation connected: an Instagram professional account, a Facebook
 * Page or a LinkedIn company page. Never a personal profile, never a password.
 *
 * The tokens are stored encrypted (`*_enc`), are never selected by default, never logged,
 * never sent to the browser or to the AI, and are deleted when the account is disconnected.
 * `pretend`: a made-up account for sample mode; it has no tokens and nothing can leave Ally.
 */
@Entity('storypot_social_accounts')
@Index('IDX_storypot_social_accounts_tenant', ['tenantId', 'status'])
export class StorypotSocialAccount {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 16 })
  platform!: StorypotPlatform;

  @Column({ name: 'external_id', type: 'varchar', length: 120 })
  externalId!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'boolean', default: false })
  pretend!: boolean;

  @Column({ type: 'varchar', length: 16, default: 'active' })
  status!: 'active' | 'disconnected';

  @Column({
    name: 'access_token_enc',
    type: 'text',
    nullable: true,
    select: false,
  })
  accessTokenEnc?: string | null;

  @Column({
    name: 'refresh_token_enc',
    type: 'text',
    nullable: true,
    select: false,
  })
  refreshTokenEnc?: string | null;

  @Column({ name: 'token_expires_at', type: 'timestamp', nullable: true })
  tokenExpiresAt?: Date | null;

  @Column({ name: 'needs_reconnect', type: 'boolean', default: false })
  needsReconnect!: boolean;

  @Column({ type: 'varchar', length: 400, default: '' })
  scopes!: string;

  @Column({ name: 'connected_by', type: 'int', nullable: true })
  connectedBy?: number | null;

  @Column({ name: 'connected_at', type: 'timestamp', default: () => 'now()' })
  connectedAt!: Date;

  @Column({ name: 'disconnected_by', type: 'int', nullable: true })
  disconnectedBy?: number | null;

  @Column({ name: 'disconnected_at', type: 'timestamp', nullable: true })
  disconnectedAt?: Date | null;
}
