import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type { ProductHubAgent } from '../constants/product-hub.constants';

/**
 * A piece of an idea (Opportunity case, Strategy fit, PRD, Design doc, Engineering doc, or one a
 * team adds). Its criteria are versioned in `product_hub_criteria_sets`; its default expertise is
 * `product_hub_piece_expertise`.
 */
@Entity('product_hub_pieces')
export class ProductHubPiece extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Permanent once created. */
  @Column({ type: 'varchar', length: 60 })
  key!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;

  /** The agent that interviews this piece. */
  @Column({ type: 'varchar', length: 20 })
  agent!: ProductHubAgent;

  /** The idea owner is asked first, before the piece's default expertise. */
  @Column({ type: 'boolean', default: false })
  ideaOwnerAnswers!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ type: 'int', nullable: true })
  updatedBy?: number | null;
}
