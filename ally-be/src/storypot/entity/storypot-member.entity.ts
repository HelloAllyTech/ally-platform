import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { StorypotMemberStatus, StorypotRole } from '../storypot.constants';

/** One person on one organisation's Storypot team. */
@Entity('storypot_members')
@Index('UQ_storypot_members_tenant_user', ['tenantId', 'userId'], {
  unique: true,
})
export class StorypotMember {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'user_id', type: 'int' })
  userId!: number;

  @Column({ type: 'varchar', length: 320 })
  email!: string;

  @Column({ type: 'varchar', length: 16 })
  role!: StorypotRole;

  @Column({ type: 'varchar', length: 16, default: 'invited' })
  status!: StorypotMemberStatus;

  @Column({ name: 'invited_by', type: 'int', nullable: true })
  invitedBy?: number | null;

  /** True when Ally staff sent the invitation (the first Owner). */
  @Column({ name: 'invited_by_staff', type: 'boolean', default: false })
  invitedByStaff!: boolean;

  @Column({ name: 'joined_at', type: 'timestamp', nullable: true })
  joinedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
