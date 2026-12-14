import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A measured comparison, stored with its numbers:
 *  - `variant` (`VAR-3`): two versions of a roleplay or of an ingredient pin
 *    played against each other by AI practice players only (never staff or
 *    counselor calls), with signals, case results, realism judge scores and a
 *    plain statement of whether the difference is real given the run count;
 *  - `benchmark` (`BENCH-1`): one builder-benchmark round, the full system
 *    against plain Claude Code on the private held-out briefs.
 * The trend of benchmark rounds is the measure of the Lab's moat.
 */
@Entity('roleplay_lab_experiments')
@Index('idx_roleplay_lab_experiments_kind', ['kind', 'createdAt'])
export class RoleplayLabExperiment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', insert: false, update: false })
  number!: number;

  @Column({ type: 'varchar', length: 16 })
  kind!: 'variant' | 'benchmark';

  /** What was compared: `LAB-002`, `ING-005`, or `builder` for a benchmark. */
  @Column({ type: 'varchar', length: 16 })
  subject!: string;

  /** The revision it is evidence for (`LAB-002-REV4`), if any. */
  @Column({ name: 'revision_ref', type: 'varchar', length: 40, nullable: true })
  revisionRef!: string | null;

  /** The two sides, e.g. `a: "0.2.0 (abc123)"`, `b: "0.2.1 (def456)"`; or the round's arms. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  sides!: Record<string, string>;

  /** Every number measured, per side. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  results!: Record<string, unknown>;

  /** The plain statement: which side did better on what, and whether it is real for the run count. */
  @Column({ type: 'text', default: '' })
  verdict!: string;

  @Column({ type: 'int', default: 0 })
  runs!: number;

  @Column({ name: 'cost_usd', type: 'real', nullable: true })
  costUsd!: number | null;

  @Column({ name: 'written_by_user_id', type: 'int', nullable: true })
  writtenByUserId!: number | null;

  @Column({ name: 'written_by_key_id', type: 'uuid', nullable: true })
  writtenByKeyId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
