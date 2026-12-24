import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * Whether an organisation reminds its learners about one course, and by when they should finish
 * it (OPP-1055). One row per (tenant, course); no row means reminders are off.
 */
@Entity('course_reminder_settings')
@Index('UQ_course_reminder_settings_tenant_track', ['tenantId', 'trackId'], {
  unique: true,
})
export class CourseReminderSetting extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'uuid' })
  trackId!: string;

  @Column({ type: 'boolean', default: false })
  enabled!: boolean;

  /** Optional due date. Reminders carry on after it, worded as overdue. */
  @Column({ type: 'timestamptz', nullable: true })
  dueAt!: Date | null;

  @Column({ type: 'integer', nullable: true })
  updatedBy!: number | null;
}
