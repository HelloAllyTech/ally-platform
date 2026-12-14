import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { LineSituation } from '../wisdom/wisdom';

/**
 * A classified failure (`FAIL-12`), whatever found it: a "not real" rating, a
 * staff feedback note or comment (classified by Claude Code from the inbox), a
 * failing test case, a long-call slip, a variant or a benchmark. One shared
 * taxonomy (`kind`, FAILURE_KINDS). `source` + `source_ref` say where it came
 * from and keep it from being recorded twice. `ingredients` are the codes the
 * roleplay pinned then, so a kind that recurs across roleplays sharing an
 * ingredient can propose a shared test case for it.
 */
@Entity('roleplay_lab_failures')
@Index('uq_roleplay_lab_failures_source', ['source', 'sourceRef'], {
  unique: true,
})
@Index('idx_roleplay_lab_failures_kind', ['kind', 'createdAt'])
export class RoleplayLabFailure {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', insert: false, update: false })
  number!: number;

  @Column({ type: 'varchar', length: 32 })
  kind!: string;

  @Column({ type: 'varchar', length: 16 })
  source!: string;

  @Column({ name: 'source_ref', type: 'varchar', length: 160 })
  sourceRef!: string;

  @Column({
    name: 'roleplay_code',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  roleplayCode!: string | null;

  @Column({
    name: 'roleplay_version',
    type: 'varchar',
    length: 32,
    nullable: true,
  })
  roleplayVersion!: string | null;

  @Column({ name: 'run_ref', type: 'varchar', length: 40, nullable: true })
  runRef!: string | null;

  @Column({ type: 'int', nullable: true })
  seq!: number | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  ingredients!: string[];

  @Column({ type: 'text', default: '' })
  quote!: string;

  @Column({ type: 'text', default: '' })
  detail!: string;

  @Column({ type: 'jsonb', nullable: true })
  situation!: LineSituation | null;

  @Column({ name: 'written_by_user_id', type: 'int', nullable: true })
  writtenByUserId!: number | null;

  @Column({ name: 'written_by_key_id', type: 'uuid', nullable: true })
  writtenByKeyId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
