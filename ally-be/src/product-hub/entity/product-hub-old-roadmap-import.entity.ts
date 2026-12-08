import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type { IdeaState } from '../capture/capture.constants';
import type { OldRoadmapLanding } from '../old-roadmap/old-roadmap.constants';

/**
 * One old Roadmap item copied into the Hub (chunk 10a): its old id and code, the idea it became,
 * what the copy last wrote and the hashes a refresh compares. The old item is kept by id only, with
 * no foreign key: nothing on the old Roadmap depends on the Hub.
 */
@Entity('product_hub_old_roadmap_imports')
export class ProductHubOldRoadmapImport extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  oldItemId!: string;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  @Column({ type: 'uuid', unique: true })
  ideaId!: string;

  @Column({ type: 'varchar', length: 20 })
  landing!: OldRoadmapLanding;

  /** The idea state the copy last set; a different state now means the Hub owns the idea. */
  @Column({ type: 'varchar', length: 20 })
  landedState!: IdeaState;

  @Column({ type: 'varchar', length: 64 })
  factsHash!: string;

  @Column({ type: 'timestamptz' })
  lastTouchedAt!: Date;

  /** The idea's title and words as the copy wrote them. */
  @Column({ type: 'varchar', length: 64 })
  textHash!: string;

  /** What the grader saw. Null for items not graded (not ideas, or end-person text). */
  @Column({ type: 'varchar', length: 64, nullable: true })
  gradedHash?: string | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  verdicts!: unknown[];

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  costUsd!: string;

  /** Deleted from the old Roadmap since it was copied. */
  @Column({ type: 'timestamptz', nullable: true })
  goneAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  lastRefreshId?: string | null;
}
