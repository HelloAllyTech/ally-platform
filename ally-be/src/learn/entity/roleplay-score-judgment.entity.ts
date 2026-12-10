import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { BehaviourVerdict } from '../util/roleplay-score-v2.util';

export enum RoleplayScoreJudgmentStatus {
  SCORED = 'scored',
  /** The judge call failed or answered nothing usable; retried by a later drain. */
  FAILED = 'failed',
  /** Nothing to judge: no rubric, or the helper never spoke. */
  SKIPPED = 'skipped',
}

/**
 * Scoring v2 (Roleplay Pilot phase 4): one judgement of a whole ended roleplay against its
 * rubric, each behaviour decided once. SHADOW: it sits beside `scenario_sessions.score` (the
 * learner's score, written only by the end-of-session event) and never changes it, so v1 and
 * v2 can be compared on real sessions before anything switches.
 *
 * Subject is a learner session or a Scenario Report run (simulated helper), never both. One
 * row per subject per judge model, so a re-judge on a new model sits beside the old verdicts.
 */
@Entity('roleplay_score_judgments')
@Index(
  'uq_roleplay_score_judgments_session_model',
  ['scenarioSessionId', 'judgeModel'],
  {
    unique: true,
    where: '"scenarioSessionId" IS NOT NULL',
  },
)
@Index(
  'uq_roleplay_score_judgments_report_model',
  ['scenarioReportId', 'judgeModel'],
  {
    unique: true,
    where: '"scenarioReportId" IS NOT NULL',
  },
)
@Index('idx_roleplay_score_judgments_scenario', ['scenarioId', 'occurredAt'])
export class RoleplayScoreJudgment extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The session's tenant; null for a Scenario Report run (platform-wide). */
  @Column({ name: 'tenant_id', type: 'varchar', nullable: true })
  tenantId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  scenarioSessionId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  scenarioReportId?: string | null;

  @Column({ type: 'int' })
  scenarioId!: number;

  @Column({ type: 'varchar', length: 16 })
  status!: RoleplayScoreJudgmentStatus;

  /** v1, as stored when judged: scenario_sessions.score, or the report's finalScore. */
  @Column({ type: 'double precision', nullable: true })
  v1Score?: number | null;

  /** v2: events' points plus each behaviour once. Same units as v1. */
  @Column({ type: 'int', nullable: true })
  score?: number | null;

  /** v2 behaviour points over the SHOULD_DO points available, 0–100. */
  @Column({ type: 'int', nullable: true })
  percent?: number | null;

  @Column({ type: 'int', default: 0 })
  behaviourPoints!: number;

  @Column({ type: 'int', default: 0 })
  eventsScore!: number;

  @Column({ type: 'int', default: 0 })
  shouldDoAvailable!: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  verdicts!: BehaviourVerdict[];

  /** Transcript lines judged, and how many were the helper's. */
  @Column({ type: 'int', default: 0 })
  lines!: number;

  @Column({ type: 'int', default: 0 })
  helperLines!: number;

  /** The model that judged ('' when the call never ran). Part of the unique key. */
  @Column({ type: 'varchar', default: '' })
  judgeModel!: string;

  @Column({ type: 'int', default: 1 })
  attempts!: number;

  /** Judge runs that answered and were voted together (ROLEPLAY_SCORING_V2_RUNS asks for them). */
  @Column({ type: 'int', default: 1 })
  judgeRuns!: number;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  /** When the conversation ended (not when it was judged). Trends read on this. */
  @Column({ type: 'timestamp', nullable: true })
  occurredAt?: Date | null;
}
