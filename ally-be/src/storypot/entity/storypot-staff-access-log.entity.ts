import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Every time Ally staff opened an organisation's scripts or videos, with the reason they gave.
 * Never edited or deleted. A staff member can read content only inside the window this row opens.
 */
@Entity('storypot_staff_access_log')
@Index('IDX_storypot_staff_access_tenant_created', ['tenantId', 'createdAt'])
export class StorypotStaffAccessLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'staff_user_id', type: 'int' })
  staffUserId!: number;

  @Column({ type: 'varchar', length: 500 })
  reason!: string;

  /** What was opened: `scripts`, `videos`, or one video's id. */
  @Column({ type: 'varchar', length: 100 })
  opened!: string;

  @Column({ name: 'expires_at', type: 'timestamp' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
