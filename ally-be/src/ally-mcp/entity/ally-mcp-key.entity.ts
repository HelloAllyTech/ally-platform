import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One key for the Ally MCP (`POST /v1/ally-mcp/mcp`): a coding agent (Claude Code) reaches every
 * tool set it carries through one server — Context Library, Product Manual, Roleplay Lab, Blog —
 * instead of one server and key each. Only the sha256 hash is stored; the key (`amk_…`) is shown
 * once. A tool set works only while the owner still passes that tool set's own gate, checked on
 * every request; the key stops working when revoked.
 */
@Entity('ally_mcp_keys')
export class AllyMcpKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('idx_ally_mcp_keys_owner')
  @Column({ name: 'owner_id', type: 'int' })
  ownerId!: number;

  @Column({ type: 'varchar', length: 80 })
  label!: string;

  @Index('uq_ally_mcp_keys_hash', { unique: true })
  @Column({ name: 'key_hash', type: 'varchar', length: 64 })
  keyHash!: string;

  @Column({ name: 'key_prefix', type: 'varchar', length: 12 })
  keyPrefix!: string;

  /** The tool sets chosen when the key was made (`AllyMcpToolset` values). */
  @Column({ type: 'text', array: true })
  toolsets!: string[];

  /** The Roleplay Lab tool set may also write to the Lab's wisdom store. */
  @Column({ name: 'lab_write', type: 'boolean', default: false })
  labWrite!: boolean;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  lastUsedAt?: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt?: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
