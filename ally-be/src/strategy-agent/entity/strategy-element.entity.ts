import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { StrategyElementStatus } from '../enum/strategy-agent.enum';
import type { StrategySources } from '../type/strategy-agent.type';

/**
 * One statement in the strategy model (spec §4). A `decided` element changes only through the
 * owner's answer or edit; the agent may only propose reopening it, as a question.
 */
@Entity('strategy_elements')
@Index('idx_strategy_elements_section', ['sectionKey', 'position'])
export class StrategyElement extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 60 })
  sectionKey!: string;

  @Column({ type: 'text' })
  statement!: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: StrategyElementStatus.HYPOTHESIS,
  })
  status!: StrategyElementStatus;

  /** 0–1. */
  @Column({ type: 'numeric', precision: 3, scale: 2, default: 0.5 })
  confidence!: string;

  @Column({
    type: 'jsonb',
    default: () => `'{"answerIds":[],"editIds":[],"evidenceIds":[]}'::jsonb`,
  })
  sources!: StrategySources;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'timestamptz', nullable: true })
  lastReviewedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  recheckAfter?: Date | null;

  /** Set when the element is retired; retired elements leave the document but keep history. */
  @Column({ type: 'timestamptz', nullable: true })
  retiredAt?: Date | null;
}
