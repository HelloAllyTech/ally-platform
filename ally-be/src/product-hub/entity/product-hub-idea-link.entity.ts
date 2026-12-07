import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type { CaptureLinkKind } from '../capture/capture.constants';

/** "Link it as evidence": an idea pointing at an earlier note or idea (chunk 04). */
@Entity('product_hub_idea_links')
export class ProductHubIdeaLink extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  linkedId!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: CaptureLinkKind;

  @Column({ type: 'int' })
  createdBy!: number;
}
