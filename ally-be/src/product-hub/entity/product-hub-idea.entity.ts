import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  CaptureKind,
  CaptureSource,
  IdeaStatus,
} from '../capture/capture.constants';

/**
 * Something a person captured on Hub Home (chunk 04): an idea, or a note kept as insight.
 * Hub content: it lives only in this table, never in the repo, the wiki or a PR.
 */
@Entity('product_hub_ideas')
@Index('idx_product_hub_ideas_owner', ['ownerUserId', 'kind', 'createdAt'])
export class ProductHubIdea extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 10 })
  kind!: CaptureKind;

  /** Ideas only: `new` or `ready_for_interview`. Null for a note. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  status?: IdeaStatus | null;

  /** The person's own words, as typed or transcribed. */
  @Column({ type: 'text' })
  words!: string;

  @Column({ type: 'varchar', length: 10 })
  source!: CaptureSource;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  /** A `product_hub_types` row; null until one is understood or picked. */
  @Column({ type: 'uuid', nullable: true })
  typeId?: string | null;

  /** Free text, as product areas are in Settings. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  area?: string | null;

  /** The understanding call's answer as it came back, and whether a call was made. */
  @Column({ type: 'jsonb', nullable: true })
  understanding?: Record<string, unknown> | null;

  @Column({ type: 'int' })
  ownerUserId!: number;

  @Column({ type: 'timestamptz', nullable: true })
  readyForInterviewAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;
}
