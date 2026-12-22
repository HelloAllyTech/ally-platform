import { BaseEntity } from 'src/common/entity/base.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * The live learner-integrity monitor's read on one roleplay session: whether the
 * learner may have been relaying another AI's words. Written from the ally-ai-learn
 * `integrity_report` SQS message; read by admins in the roleplay session log.
 *
 * Flag for review, never enforcement: nothing about the learner's session, score,
 * course gate or certificate reads this table. A flag costs an admin a minute, which
 * is why the monitor's behavioural signals are allowed to be imperfect.
 *
 * One row per session. The latest report supersedes the earlier (each carries the
 * session's worst moment), guarded by `seq` so a redelivered or late older message
 * can never overwrite a newer one. See the migration header for the reasoning.
 */
@Index('scenario_session_integrity_session_idx', ['scenarioSessionId'], {
  unique: true,
})
@Entity('scenario_session_integrity')
export class ScenarioSessionIntegrity extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  scenarioSessionId!: string;

  /** 'clear' | 'watch' | 'flagged'. */
  @Column()
  level!: string;

  /** 0–100; higher means more likely relayed. */
  @Column({ type: 'numeric', precision: 5, scale: 1 })
  score!: string;

  /** The monitor's reasons: `{name, strength, points, detail}[]`. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  signals!: Record<string, any>[];

  @Column({ default: 0 })
  learnerTurns!: number;

  @Column({ default: 0 })
  longReplies!: number;

  @Column({ default: 0 })
  latencySamples!: number;

  @Column({ type: 'numeric', precision: 6, scale: 2, nullable: true })
  latencyMedianS?: string | null;

  @Column({ type: 'numeric', precision: 6, scale: 3, nullable: true })
  latencyCv?: string | null;

  /** True for the end-of-session report; false for the mid-call flag. */
  @Column({ default: false })
  final!: boolean;

  /** Agent-assigned, rising per session. Ordering key for the guarded upsert. */
  @Column()
  seq!: number;

  @Column({ nullable: true })
  language?: string;

  @Column({ nullable: true })
  env?: string;
}
