import { UserStatus } from '../constants/user-status.constants';
import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';
import { BaseEntity } from '../../common/entity/base.entity';

@Entity('users')
// Email, username and phone are unique within an organisation, not across Ally:
// one person may hold an account in several organisations
// (docs/multi-org-login.md; migration UsersUniquePerOrganisation1995750000000).
@Index('UQ_users_tenant_email', ['tenantId', 'email'], { unique: true })
@Index('UQ_users_tenant_username', ['tenantId', 'username'], { unique: true })
@Index('UQ_users_tenant_phone', ['tenantId', 'phone'], {
  unique: true,
  where: '"phone" IS NOT NULL',
})
@Index('IDX_users_email', ['email'])
@Index(['tenantId', 'externalId'], {
  unique: true,
  where: '"externalId" IS NOT NULL',
})
export class User extends BaseEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  email!: string;

  @Column({ select: false, nullable: true })
  password?: string;

  @Column()
  name!: string;

  @Column()
  status!: UserStatus;

  // False for accounts created in bulk by an admin (name left blank); the user
  // is prompted to fill in remaining fields on first login. Defaults true so
  // every pre-existing / individually-created account is treated as complete.
  @Column({ type: 'boolean', default: true })
  profileCompleted!: boolean;

  @Column()
  username!: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, any>;

  @Column({ type: 'text', nullable: true })
  phone?: string;

  @Column({ type: 'text', nullable: true })
  externalId?: string;

  @Column({ nullable: true })
  createdBy?: number;

  @Column({ nullable: true })
  updatedBy?: number;

  @Column({ nullable: true })
  suspendedBy?: number;

  @Column({ nullable: true })
  suspendedAt?: Date;

  @Column({ type: 'boolean', default: false })
  termsAndAgreementApproved!: boolean;

  @Column({ type: 'timestamp', nullable: true })
  termsAndAgreementApprovedAt?: Date;

  @Column({ nullable: true })
  profileImageUrl?: string;

  // Throttled write from JwtStrategy.validate() (LastActiveService, 15-min
  // throttle) — not a precise last-request timestamp, just enough to detect
  // sustained disengagement for the engagement-reminder evaluator.
  @Column({ type: 'timestamp', nullable: true })
  lastActiveAt?: Date;
}
