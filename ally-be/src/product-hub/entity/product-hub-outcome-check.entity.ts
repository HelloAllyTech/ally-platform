import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type {
  OutcomeAnswer,
  OutcomeCheckStatus,
  OutcomeFigure,
} from '../outcomes/outcomes.constants';

/**
 * 12-25: "Did this solve the problem?", asked in Decisions some weeks after release. One row per
 * round: "Too early to tell" asks once more. `askedUserIds` is who has been asked, in order.
 */
@Entity('product_hub_outcome_checks')
@Unique('UQ_product_hub_outcome_checks_round', ['opportunityId', 'round'])
export class ProductHubOutcomeCheck {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'int', default: 1 })
  round!: number;

  @Column({ type: 'varchar', length: 12, default: 'open' })
  status!: OutcomeCheckStatus;

  @Column({ type: 'int', array: true, default: () => "'{}'" })
  askedUserIds!: number[];

  @Column({ type: 'timestamptz', default: () => 'now()' })
  movedAt!: Date;

  @Column({ type: 'jsonb', nullable: true })
  figureAfter?: OutcomeFigure | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  answer?: OutcomeAnswer | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note?: string | null;

  @Column({ type: 'int', nullable: true })
  answeredBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
