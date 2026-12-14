import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One piece of evidence for (or, with `supports` false, against) a ledger
 * entry: a run (`LAB-002-R40`), a case result (`LAB-002-T05`), a signal
 * comparison, a staff rating, a failure (`FAIL-12`), a variant result
 * (`VAR-3`), a benchmark round (`BENCH-1`), another revision or a note. Kept
 * append-only: a lesson's confidence and its need for a re-check come from
 * these rows. `observed_at` is when the evidence is from (a run's date), not
 * when it was written down.
 */
@Entity('roleplay_lab_evidence')
@Index('idx_roleplay_lab_evidence_entry', ['entryId', 'observedAt'])
export class RoleplayLabEvidence {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'entry_id', type: 'uuid' })
  entryId!: string;

  /** EVIDENCE_KINDS: run, case, signal, rating, failure, variant, benchmark, revision, note. */
  @Column({ type: 'varchar', length: 16 })
  kind!: string;

  @Column({ type: 'varchar', length: 120, default: '' })
  ref!: string;

  @Column({ type: 'text', default: '' })
  summary!: string;

  @Column({ type: 'boolean', default: true })
  supports!: boolean;

  @Column({ name: 'observed_at', type: 'timestamptz' })
  observedAt!: Date;

  @Column({ name: 'written_by_user_id', type: 'int', nullable: true })
  writtenByUserId!: number | null;

  @Column({ name: 'written_by_key_id', type: 'uuid', nullable: true })
  writtenByKeyId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
