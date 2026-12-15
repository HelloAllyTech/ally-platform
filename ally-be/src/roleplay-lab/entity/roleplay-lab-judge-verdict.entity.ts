import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * An automatic judge's verdict on one character line that staff rated, so the
 * judge can be calibrated against staff: `judge` is `realism` (the realism
 * judge, ING-031) or `case` (the test-case judge's realistic answer, ING-028),
 * and `judge_version` its prompt and model. One row per line per judge
 * version.
 */
@Entity('roleplay_lab_judge_verdicts')
@Index(
  'uq_roleplay_lab_judge_verdicts_line',
  ['runId', 'seq', 'judge', 'judgeVersion'],
  { unique: true },
)
export class RoleplayLabJudgeVerdict {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  @Column({ type: 'int' })
  seq!: number;

  @Column({ type: 'varchar', length: 16 })
  judge!: string;

  @Column({ name: 'judge_version', type: 'varchar', length: 80 })
  judgeVersion!: string;

  @Column({ type: 'varchar', length: 16 })
  verdict!: 'real' | 'not_real';

  @Column({ type: 'varchar', length: 32, nullable: true })
  reason!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
