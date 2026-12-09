import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type { OpportunityStatus } from '../opportunities/opportunities.constants';

/**
 * An idea that became an Opportunity once every piece it needs locked (chunk 08). The code
 * carries on the old Roadmap's `OPP-` sequence (HP1) and stays with the idea if a piece is
 * reopened and it locks again. Hub content lives in Hub tables only (rule 1).
 */
@Entity('product_hub_opportunities')
@Index('idx_product_hub_opportunities_became', ['becameAt'])
export class ProductHubOpportunity extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  ideaId!: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status!: OpportunityStatus;

  @Column({ type: 'int', nullable: true })
  leaderUserId?: number | null;

  @Column({ type: 'int', nullable: true })
  leaderChosenBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  leaderChosenAt?: Date | null;

  /** When it first became an Opportunity. */
  @Column({ type: 'timestamptz' })
  becameAt!: Date;

  /** When its last needed piece last locked. */
  @Column({ type: 'timestamptz' })
  lockedAt!: Date;

  /** When a reopened piece last moved it back (status `revisiting`). */
  @Column({ type: 'timestamptz', nullable: true })
  revisitedAt?: Date | null;
}
