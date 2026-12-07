import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import {
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
  StrategyQuestionStatus,
} from '../enum/strategy-agent.enum';
import type {
  StrategyFormatConfig,
  StrategyInsight,
  StrategyQuestionOption,
  StrategyScoreBreakdown,
} from '../type/strategy-agent.type';

/**
 * A question card. `live` cards fill slots 1–10 of the feed; `bench` cards wait, ranked, to
 * refill a slot the moment one is answered (spec §7.5). A partial unique index keeps one live
 * card per slot.
 */
@Entity('strategy_questions')
@Index('idx_strategy_questions_status', ['status', 'score'])
export class StrategyQuestion extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  text!: string;

  /** "Why I'm asking." */
  @Column({ type: 'text', default: '' })
  why!: string;

  /** A short topic label, used for diversity and skip cool-downs. */
  @Column({ type: 'varchar', length: 80, default: '' })
  topic!: string;

  /** Section keys and element ids the answer affects. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  affects!: string[];

  @Column({
    type: 'varchar',
    length: 30,
    default: StrategyQuestionFormat.PICK_ONE,
  })
  format!: StrategyQuestionFormat;

  @Column({ type: 'jsonb', nullable: true })
  formatConfig?: StrategyFormatConfig | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  options!: StrategyQuestionOption[];

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  evidenceIds!: string[];

  /** What the owner can learn from this card (chunk 19); null on older cards. */
  @Column({ type: 'jsonb', nullable: true })
  insight?: StrategyInsight | null;

  @Column({ type: 'varchar', length: 30 })
  originKind!: StrategyQuestionOrigin;

  @Column({ type: 'varchar', length: 100, nullable: true })
  originRef?: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: StrategyQuestionStatus.BENCH,
  })
  status!: StrategyQuestionStatus;

  /** 1–10 while live. */
  @Column({ type: 'int', nullable: true })
  slot?: number | null;

  @Column({ type: 'numeric', precision: 8, scale: 4, default: 0 })
  score!: string;

  @Column({ type: 'jsonb', nullable: true })
  scoreBreakdown?: StrategyScoreBreakdown | null;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  liveAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  supersededReason?: string | null;
}
