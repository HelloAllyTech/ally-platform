import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  CopilotEvalOverrides,
  CopilotEvalPromptCandidate,
  CopilotEvalSuiteSplit,
  CopilotEvalSuiteStatus,
  CopilotEvalSuiteSummary,
  CopilotEvalSuiteTrigger,
  CopilotEvalVerdict,
} from '../eval/type/copilot-eval.type';

/**
 * One run of the good bot copilot's evaluation set (Good Bots phase 2): a set of cases, each
 * played `repetitions` times in a sandbox, with whatever candidate prompt or model settings it
 * was asked to try.
 *
 * A `prompt_gate` suite is also the record of a proposed change to one of the copilot's gated
 * prompts: `candidate` goes live only if `verdict.pass`, and `publishedAt` says it did. Nothing
 * else publishes a gated copilot prompt. Not tenant-scoped: every bot in a case is made up.
 */
@Entity('copilot_eval_suites')
@Index('idx_copilot_eval_suites_created', ['createdAt'])
export class CopilotEvalSuite extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  trigger!: CopilotEvalSuiteTrigger;

  @Column({ type: 'varchar', length: 20 })
  status!: CopilotEvalSuiteStatus;

  /** Which cases: dev, holdout, or both. */
  @Column({ type: 'varchar', length: 10 })
  split!: CopilotEvalSuiteSplit;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  caseIds!: string[];

  /** A fingerprint of the cases as they were when it started: a baseline is reused only on a match. */
  @Column({ type: 'varchar', length: 64 })
  casesHash!: string;

  @Column({ type: 'int' })
  repetitions!: number;

  /** Whether the judge scored each run (sensible, plain words, mistakes named). */
  @Column({ type: 'boolean', default: true })
  judge!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  overrides?: CopilotEvalOverrides | null;

  @Column({ type: 'jsonb', nullable: true })
  candidate?: CopilotEvalPromptCandidate | null;

  @Column({ type: 'jsonb', nullable: true })
  summary?: CopilotEvalSuiteSummary | null;

  @Column({ type: 'jsonb', nullable: true })
  verdict?: CopilotEvalVerdict | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  /** Times another process picked the suite up after the one running it went away. */
  @Column({ type: 'int', default: 0 })
  resumeCount!: number;
}
