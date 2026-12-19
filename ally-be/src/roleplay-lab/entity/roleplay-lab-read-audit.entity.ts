import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One read of a run's saved conversation: by an agent through the Ally MCP (`via` `mcp`, with
 * the key and its owner) or by staff in the admin dashboard (`admin`, with the user). Append-only
 * and holds run references only, never the conversation.
 */
@Entity('roleplay_lab_read_audit')
@Index('idx_roleplay_lab_read_audit_created', ['createdAt'])
export class RoleplayLabReadAudit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 8 })
  via!: 'mcp' | 'admin';

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  @Column({ name: 'key_id', type: 'varchar', length: 64, nullable: true })
  keyId!: string | null;

  @Column({ type: 'varchar', length: 40 })
  tool!: string;

  @Column({ name: 'run_refs', type: 'jsonb', default: () => "'[]'::jsonb" })
  runRefs!: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
