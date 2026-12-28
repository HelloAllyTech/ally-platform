import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * One tour a learner has seen or skipped (OPP-0508). No row: not seen yet, so
 * the app shows it. Keyed by user, not device, so web and app agree.
 */
@Entity('learner_tour_views')
@Index('UQ_learner_tour_views_user_tour', ['userId', 'tourKey'], {
  unique: true,
})
export class LearnerTourView extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'integer' })
  userId!: number;

  /** `welcome` or `item:<TrackItemType>`; see LEARNER_TOUR_KEYS. */
  @Column({ type: 'varchar', length: 64 })
  tourKey!: string;
}
