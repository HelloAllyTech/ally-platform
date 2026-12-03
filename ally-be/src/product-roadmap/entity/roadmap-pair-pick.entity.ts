import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * One pair of ideas shown to one person in one day's product-updates email, and which of the two
 * they tapped. See CreateRoadmapPairPicks1992700000000 and RoadmapPairService.
 *
 * Invariants (all CHECKs in the migration): the two ideas differ; `chosenOpportunityId` is null
 * or one of the two; `pickedAt` is set exactly when a choice is. Tapping the other card replaces
 * the choice, so a pair holds at most one pick. (userId, dayKey, slot) is unique, which makes
 * "today's pairs for this person" idempotent: a second send on the same day reuses the rows.
 */
@Entity('roadmap_pair_picks')
@Unique('UQ_roadmap_pair_picks_user_day_slot', ['userId', 'dayKey', 'slot'])
@Index('idx_roadmap_pair_picks_user', ['userId', 'dayKey'])
export class RoadmapPairPick extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Ally users.id. Integer, no FK, per the roadmap's convention. */
  @Column({ type: 'int' })
  userId!: number;

  /** The IST business date ('YYYY-MM-DD') of the email that showed this pair. */
  @Column({ type: 'varchar', length: 10 })
  dayKey!: string;

  /** Position in that day's email, from 1. */
  @Column({ type: 'smallint' })
  slot!: number;

  @Column({ type: 'uuid' })
  opportunityAId!: string;

  @Column({ type: 'uuid' })
  opportunityBId!: string;

  /** The idea they tapped; null until they tap one. */
  @Column({ type: 'uuid', nullable: true })
  chosenOpportunityId!: string | null;

  /** When the current choice was made (a change of mind moves it). */
  @Column({ type: 'timestamptz', nullable: true })
  pickedAt!: Date | null;

  /**
   * When they passed on this pair on the Voting tab ("can't choose"); null otherwise. Never set
   * together with a choice (CHECK): picking later clears it. A skip is not a vote, so it never
   * reaches the scores.
   */
  @Column({ type: 'timestamptz', nullable: true })
  skippedAt!: Date | null;

  /**
   * `email`: one of the day's pairs in the product-updates email (slots 1–3, the ones the email
   * lists). `voting`: made on demand when the Voting tab ran out of the email's pairs.
   */
  @Column({ type: 'varchar', length: 10, default: 'email' })
  origin!: 'email' | 'voting';
}
