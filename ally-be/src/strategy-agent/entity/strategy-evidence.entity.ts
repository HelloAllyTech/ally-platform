import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * One fact a researcher found, with its citation and freshness (spec §5). Excerpts are scrubbed
 * before they are stored; personal data never reaches this table (the fence, spec §5.2).
 */
@Entity('strategy_evidence')
@Index('idx_strategy_evidence_source', ['sourceType', 'observedAt'])
export class StrategyEvidence extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** manual | code | analytics | ux | roadmap | interviews | business | context_library | roleplay_themes | web | owner */
  @Column({ type: 'varchar', length: 40 })
  sourceType!: string;

  /** Where to look: a manual slug, a file path, a URL, a metric name. */
  @Column({ type: 'varchar', length: 500, default: '' })
  sourceRef!: string;

  @Column({ type: 'text' })
  claim!: string;

  @Column({ type: 'text', default: '' })
  excerpt!: string;

  @Column({ type: 'numeric', precision: 3, scale: 2, default: 0.6 })
  confidence!: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  observedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  staleAfter?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  supersededAt?: Date | null;
}
