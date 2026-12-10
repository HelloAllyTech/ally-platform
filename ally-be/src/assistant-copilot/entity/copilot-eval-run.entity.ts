import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  CopilotEvalJudgement,
  CopilotEvalObserved,
  CopilotEvalRunMetrics,
  CopilotEvalRunScores,
  CopilotEvalRunStatus,
  CopilotEvalSplit,
  CopilotEvalTurnRecord,
} from '../eval/type/copilot-eval.type';

/** One case played once, inside a suite. */
@Entity('copilot_eval_runs')
@Index('idx_copilot_eval_runs_suite', ['suiteId'])
@Index('idx_copilot_eval_runs_case', ['caseId', 'createdAt'])
export class CopilotEvalRun extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  suiteId!: string;

  /** The case's id in `src/assistant-copilot/eval/cases` (or the holdout file). */
  @Column({ type: 'varchar', length: 80 })
  caseId!: string;

  @Column({ type: 'varchar', length: 10 })
  split!: CopilotEvalSplit;

  /** 1-based: the same case runs several times because the model is not deterministic. */
  @Column({ type: 'int' })
  repetition!: number;

  @Column({ type: 'varchar', length: 20 })
  status!: CopilotEvalRunStatus;

  @Column({ type: 'jsonb', nullable: true })
  observed?: CopilotEvalObserved | null;

  @Column({ type: 'jsonb', nullable: true })
  scores?: CopilotEvalRunScores | null;

  @Column({ type: 'jsonb', nullable: true })
  judge?: CopilotEvalJudgement | null;

  @Column({ type: 'jsonb', nullable: true })
  metrics?: CopilotEvalRunMetrics | null;

  @Column({ type: 'jsonb', nullable: true })
  transcript?: CopilotEvalTurnRecord[] | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt?: Date | null;
}
