import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * MESH2: a builder's own OpenRouter key, one per account. Encrypted with `CryptoService` (AES-256-GCM,
 * as MESH1's `model_router_key`), never returned, logged or sent to a model; only `last4` is shown.
 */
@Entity('account_model_keys')
export class AccountModelKey {
  @PrimaryColumn({ type: 'uuid', name: 'account_id' })
  accountId!: string;

  @Column({ type: 'text', name: 'key_enc' })
  keyEnc!: string;

  @Column({ type: 'varchar', length: 4 })
  last4!: string;

  /** The builder's own model list (narrows Ally's, never widens it); null = all Ally allows. */
  @Column({ type: 'jsonb', nullable: true })
  allowlist!: string[] | null;

  @Column({ type: 'integer', name: 'set_by', nullable: true })
  setBy!: number | null;

  @Column({ type: 'timestamp', name: 'set_at', default: () => 'now()' })
  setAt!: Date;

  @Column({ type: 'timestamp', name: 'tested_at', nullable: true })
  testedAt!: Date | null;

  /** OpenRouter refused the key mid-conversation; cleared by a passing Test key. */
  @Column({ type: 'timestamp', name: 'failing_since', nullable: true })
  failingSince!: Date | null;

  /** A short code only (`refused`, `no_credit`), never OpenRouter's text. */
  @Column({ type: 'varchar', length: 40, name: 'failure_code', nullable: true })
  failureCode!: string | null;
}
