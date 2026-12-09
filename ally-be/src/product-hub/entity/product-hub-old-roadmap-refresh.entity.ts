import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  ImportStatus,
  ImportTrigger,
} from '../old-roadmap/old-roadmap-import.constants';

/** One copy of the old Roadmap into the Hub: the first import or a refresh (chunk 10a). */
@Entity('product_hub_old_roadmap_refreshes')
@Index('idx_product_hub_old_roadmap_refreshes_created', ['createdAt'])
export class ProductHubOldRoadmapRefresh extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 10 })
  trigger!: ImportTrigger;

  @Column({ type: 'varchar', length: 20, default: 'running' })
  status!: ImportStatus;

  @Column({ type: 'int', nullable: true })
  startedBy?: number | null;

  /** The dry run whose review (lands as, leave out) it honoured. */
  @Column({ type: 'uuid', nullable: true })
  reviewRunId?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  model?: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 4 })
  capUsd!: string;

  @Column({ type: 'int', default: 0 })
  itemCount!: number;

  @Column({ type: 'int', default: 0 })
  added!: number;

  @Column({ type: 'int', default: 0 })
  updated!: number;

  @Column({ type: 'int', default: 0 })
  closed!: number;

  @Column({ type: 'int', default: 0 })
  regraded!: number;

  @Column({ type: 'int', default: 0 })
  reused!: number;

  @Column({ type: 'int', default: 0 })
  unchanged!: number;

  @Column({ type: 'int', default: 0 })
  kept!: number;

  @Column({ type: 'int', default: 0 })
  leftOut!: number;

  @Column({ type: 'int', default: 0 })
  notReached!: number;

  @Column({ type: 'int', default: 0 })
  failed!: number;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
