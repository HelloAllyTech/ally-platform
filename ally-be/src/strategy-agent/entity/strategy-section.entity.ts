import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { StrategySectionStatus } from '../enum/strategy-agent.enum';

/**
 * The strategy's structure, stored as data so the agent can evolve it without a deploy
 * (decision D11). A structural change is always approved by the owner first, as a question.
 */
@Entity('strategy_sections')
@Index('idx_strategy_sections_position', ['position'])
export class StrategySection extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 60, unique: true })
  key!: string;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  @Column({ type: 'text', default: '' })
  purpose!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({
    type: 'varchar',
    length: 20,
    default: StrategySectionStatus.ACTIVE,
  })
  status!: StrategySectionStatus;
}
