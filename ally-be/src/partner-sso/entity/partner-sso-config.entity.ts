import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** One public key a partner signs with. Up to two are active, for rotation. */
export interface PartnerSsoPublicKey {
  /** Ally-assigned id, shown in the admin screen; also accepted as the JWT `kid`. */
  id: string;
  /** SPKI PEM (`-----BEGIN PUBLIC KEY-----`). RSA or EC. Never a private key. */
  pem: string;
  /** SHA-256 of the DER key, hex, first 16 chars: lets admins and partners compare keys. */
  fingerprint: string;
  addedAt: string;
}

/**
 * Partner single sign-on for one organisation (tenant). Generic: any partner
 * that runs its own login can be switched on from super admin by a platform
 * admin, with no code change. See docs/partner-sso.md.
 *
 * The partner signs a short-lived RS256/ES256 JWT with its private key; Ally
 * checks it with `publicKeys`. `issuer` is the `iss` the partner must send.
 */
@Entity('partner_sso_configs')
export class PartnerSsoConfig {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'boolean', default: false })
  enabled!: boolean;

  /** The JWT `iss` this partner sends. Ally assigns it (the org code); unique. */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 120 })
  issuer!: string;

  @Column({ name: 'public_keys', type: 'jsonb', default: () => "'[]'" })
  publicKeys!: PartnerSsoPublicKey[];

  /**
   * Where Ally sends a signed-out visitor of this org (a course link with
   * `?org=<code>`), with `return_to=<Ally path>` appended. https only.
   */
  @Column({ name: 'login_start_url', type: 'text', nullable: true })
  loginStartUrl?: string | null;

  /** Create a learner account on a first SSO login when none exists. */
  @Column({ name: 'auto_create_users', type: 'boolean', default: true })
  autoCreateUsers!: boolean;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
