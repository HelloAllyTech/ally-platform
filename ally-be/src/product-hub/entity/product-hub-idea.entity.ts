import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  CaptureKind,
  CaptureSource,
  IdeaState,
  IdeaStatus,
} from '../capture/capture.constants';

/**
 * An idea a person captured on Hub Home (chunk 04). Ideas only since plan.md HP10: what was a note
 * is a Not started idea. Hub content: it lives only in this table, never in the repo, the wiki or
 * a PR.
 */
@Entity('product_hub_ideas')
@Index('idx_product_hub_ideas_owner', ['ownerUserId', 'kind', 'createdAt'])
export class ProductHubIdea extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Before HP10: `idea` or `note`. Kept, not read; inserts write `idea`. A later cleanup drops it. */
  @Column({ type: 'varchar', length: 10 })
  kind!: CaptureKind;

  /** Before HP10: `new` or `ready_for_interview` (null for a note). Kept, not read. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  status?: IdeaStatus | null;

  /** Not started, In interview, Opportunity or Closed (HP10). */
  @Column({ type: 'varchar', length: 20, default: 'not_started' })
  state!: IdeaState;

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

  /** Copied from the old Roadmap (chunk 10a): its old `OPP-` code. Null for ideas made in the Hub. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  oldRoadmapCode?: string | null;

  /** The version of How things get decided its interview started with (12-23). Null before then. */
  @Column({ type: 'int', nullable: true })
  rulesVersion?: number | null;

  /** How it doesn't fit the definitions, for its product owner (12-23). It never holds the idea. */
  @Column({ type: 'text', nullable: true })
  fitRemark?: string | null;
}
