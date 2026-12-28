import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/** A learner who turned off reminders for one course (OPP-1055). */
@Entity('course_reminder_opt_outs')
@Index('UQ_course_reminder_opt_outs_user_track', ['userId', 'trackId'], {
  unique: true,
})
export class CourseReminderOptOut extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'integer' })
  userId!: number;

  @Column({ type: 'uuid' })
  trackId!: string;
}
