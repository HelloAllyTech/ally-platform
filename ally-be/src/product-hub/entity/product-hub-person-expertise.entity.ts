import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * A person holding an expertise tag. `position` orders the tag's people: the first is the tag's
 * default, the rest are alternatives the Hub suggests. `areas` narrows the person to product areas
 * (free-text labels for now); empty means every area.
 */
@Entity('product_hub_person_expertise')
export class ProductHubPersonExpertise extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tagId!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  areas!: string[];

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;
}
