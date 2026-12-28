import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { OutcomeFigure, StopReason } from '../outcomes/outcomes.constants';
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

  // ── Chunk 10d: a Hub-born Opportunity's lifecycle and details. An imported one keeps these on
  // its old `roadmap_opportunities` row (the one source of truth), so they stay empty for it.

  /** 12-15: the Builder session it was sent to ("Send to Builder"), and who sent it, when. */
  @Column({ type: 'uuid', nullable: true })
  builderSessionId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  builderSentAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  builderSentBy?: number | null;

  /** A stage set by hand: `to_build`, `building` or `released`; null is worked out. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  stageOverride?: string | null;

  @Column({ type: 'int', nullable: true })
  stageOverrideBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  stageOverrideAt?: Date | null;

  /** A person marked it released (never automatic). */
  @Column({ type: 'timestamptz', nullable: true })
  releasedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  releasedBy?: number | null;

  /** Put aside as Not pursuing, with the reason (required). Reopen clears all three. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  notPursuingReason?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  notPursuingAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  notPursuingBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  archivedBy?: number | null;

  /** 'YYYY-MM', or null when unscheduled. */
  @Column({ type: 'varchar', length: 7, nullable: true })
  plannedMonth?: string | null;

  /** The old Roadmap's sizes, S to XXL, stored lowercase. */
  @Column({ type: 'varchar', length: 4, nullable: true })
  size?: string | null;

  /** A product goal from the old Roadmap's goals list. */
  @Column({ type: 'uuid', nullable: true })
  goalId?: string | null;

  /** 12-25: why work stopped (Not pursuing or archived), from STOP_REASONS; null on older rows. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  stopReason?: StopReason | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  stopNote?: string | null;

  /** 12-25: the success signal's figure when it was accepted (an agent's proposal only). */
  @Column({ type: 'jsonb', nullable: true })
  figureBefore?: OutcomeFigure | null;
}
