import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * "Everyone in this organization may see this Lab roleplay." A Lab roleplay
 * offered to an organization is seen by nobody until staff pick groups (cohort
 * restriction rows) or set this row — the opposite of the usual rule, where no
 * restriction rows mean the whole tenant. Restriction rows still narrow it when
 * both exist. Carries an explicit `tenantId` (the organization it is for).
 */
@Entity('roleplay_lab_release_audiences')
@Unique('UQ_roleplay_lab_release_audiences', ['scenarioId', 'tenantId'])
export class RoleplayLabReleaseAudience {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'scenario_id', type: 'int' })
  scenarioId!: number;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  /** Only `everyone` today. */
  @Column({ type: 'varchar', length: 16, default: 'everyone' })
  audience!: 'everyone';

  @Column({ name: 'set_by', type: 'int', nullable: true })
  setBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
