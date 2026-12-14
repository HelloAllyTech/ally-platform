import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { WisdomTags } from '../wisdom/wisdom';

/**
 * One record of the evidence ledger: a **revision** (one attempt to improve a
 * roleplay or an ingredient, `LAB-002-REV3`, `ING-005-REV2`) or a **lesson**
 * (what settled revisions taught, `ING-005-L1`; the cookbook's are
 * `ING-017-L…`). Its prose (`fields`: Tried, Because… or Do, Because…) lives
 * here and not in the public repo; the repo keeps only the ids and statuses
 * its checks need. Evidence and counter-evidence are rows of
 * `roleplay_lab_evidence`; `confidence` and `recheck_reason` are recomputed
 * from them whenever evidence is added. `tags` (codes, skills, feelings,
 * failure kinds) are what builders retrieve it by.
 */
@Entity('roleplay_lab_ledger_entries')
@Index('idx_roleplay_lab_ledger_target', ['target', 'kind'])
export class RoleplayLabLedgerEntry {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: 'revision' | 'lesson';

  /** `LAB-002-REV3` or `ING-005-L1`: unique, never reused. */
  @Index('uq_roleplay_lab_ledger_ref', { unique: true })
  @Column({ type: 'varchar', length: 40 })
  ref!: string;

  /** The roleplay or ingredient it is about (`LAB-002`, `ING-005`). */
  @Column({ type: 'varchar', length: 16 })
  target!: string;

  /** A revision's version, or null when it never shipped (and for lessons). */
  @Column({ type: 'varchar', length: 32, nullable: true })
  version!: string | null;

  /** A revision's status (shipped, kept…) or a lesson's (active, retired). */
  @Column({ type: 'varchar', length: 16 })
  status!: string;

  @Column({ type: 'varchar', length: 300, default: '' })
  title!: string;

  /** The entry's lines, by name: Tried, Because, Expected, Result, Learned; or Do, Because, From, Seen in, Ingredients. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  fields!: Record<string, string>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  tags!: WisdomTags;

  /** 0-1 from its evidence; null with none. */
  @Column({ type: 'real', nullable: true })
  confidence!: number | null;

  /** Why it should be re-checked (old or contradicted evidence), or null. */
  @Column({
    name: 'recheck_reason',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  recheckReason!: string | null;

  /** How it got here: `import` (from the repo's journals), `mcp`, `admin`. */
  @Column({ type: 'varchar', length: 16 })
  source!: string;

  /** Whose key or account last wrote it. */
  @Column({ name: 'written_by_user_id', type: 'int', nullable: true })
  writtenByUserId!: number | null;

  @Column({ name: 'written_by_key_id', type: 'uuid', nullable: true })
  writtenByKeyId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
