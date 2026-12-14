import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A held-out brief for the builder benchmark (`BRIEF-1`…): a roleplay that is
 * never built for real, and its held-out cases (black-box: they need only the
 * character's words), written once. Private: only a write-scoped key reads
 * them, so a builder in a benchmark round never sees the cases it is scored
 * on.
 */
@Entity('roleplay_lab_benchmark_briefs')
export class RoleplayLabBenchmarkBrief {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text' })
  brief!: string;

  @Column({
    name: 'held_out_cases',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  heldOutCases!: unknown[];

  @Column({ name: 'written_by_key_id', type: 'uuid', nullable: true })
  writtenByKeyId!: string | null;

  @Column({ name: 'written_by_user_id', type: 'int', nullable: true })
  writtenByUserId!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
