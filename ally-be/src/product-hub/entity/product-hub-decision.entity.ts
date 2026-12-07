import { Column, Entity, PrimaryColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  ProductHubDecision,
  ProductHubDecisionRole,
  ProductHubHolderKind,
} from '../constants/product-hub.constants';

/**
 * Who makes one decision (PRD §7.3): a role or a person, with an optional backup who gets it
 * once the reminder delay passes. `assign_leader` is overridden by the settings switch
 * `ownerAssignsLeaders` (see ProductHubSettingsService.effectiveHolder).
 */
@Entity('product_hub_decisions')
export class ProductHubDecisionRow extends BaseWithoutTenantEntity {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  key!: ProductHubDecision;

  @Column({ type: 'varchar', length: 10 })
  holderKind!: ProductHubHolderKind;

  @Column({ type: 'varchar', length: 40, nullable: true })
  holderRole?: ProductHubDecisionRole | null;

  @Column({ type: 'int', nullable: true })
  holderUserId?: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  backupKind?: ProductHubHolderKind | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  backupRole?: ProductHubDecisionRole | null;

  @Column({ type: 'int', nullable: true })
  backupUserId?: number | null;

  @Column({ type: 'int', nullable: true })
  updatedBy?: number | null;
}
