import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A key a coding agent (Claude Code) uses on the Lab's MCP to read runs,
 * feedback and the wisdom store; a `write` key may also record revisions,
 * lessons, failures and experiments in the store, each write naming the key's
 * owner. Only the sha256 hash is stored; the key (`rlk_…`) is shown
 * once. It stops working when revoked, or when its owner no longer holds the
 * Roleplay Lab toggle. Modelled on `manual_agent_keys`.
 */
@Entity('roleplay_lab_agent_keys')
export class RoleplayLabAgentKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'owner_id', type: 'int' })
  ownerId!: number;

  @Column({ type: 'varchar', length: 80 })
  label!: string;

  @Index('uq_roleplay_lab_agent_keys_hash', { unique: true })
  @Column({ name: 'key_hash', type: 'varchar', length: 64 })
  keyHash!: string;

  /** `read` (the MCP's read tools) or `write` (also its write tools). */
  @Column({ type: 'varchar', length: 8, default: 'read' })
  scope!: 'read' | 'write';

  @Column({ name: 'key_prefix', type: 'varchar', length: 12 })
  keyPrefix!: string;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  lastUsedAt?: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt?: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
