import { Column, Entity, PrimaryColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * An idea's preference score from the daily pairs: the chance, 0–100, that staff pick it over a
 * typical open idea. Fitted from every row of `roadmap_pair_picks` by RoadmapPairService
 * (Bradley–Terry, with a prior and an age decay — see roadmap-preference.util.ts) and joined
 * into the composite rank as its sixth factor.
 *
 * DERIVED, NEVER EDITED: every recompute replaces the whole table from the picks, so it can be
 * dropped and rebuilt at any time. An idea with no row ranks as a neutral 50.
 */
@Entity('roadmap_preference_scores')
export class RoadmapPreferenceScore extends BaseWithoutTenantEntity {
  @PrimaryColumn({ type: 'uuid' })
  opportunityId!: string;

  /** 0–100. numeric comes back from pg as a string — read it through Number(). */
  @Column({ type: 'numeric', precision: 5, scale: 2 })
  score!: string;

  /** Answered pairs this idea was in (raw count, before the age decay). */
  @Column({ type: 'int', default: 0 })
  comparisons!: number;

  /** Of those, how many it won. */
  @Column({ type: 'int', default: 0 })
  wins!: number;

  @Column({ type: 'timestamptz' })
  computedAt!: Date;
}
