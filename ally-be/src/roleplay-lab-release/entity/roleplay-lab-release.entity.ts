import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * `converted`: staff turned the released copy into a normal Studio roleplay
 * (RoleplayLabConvertService); the Lab can no longer send or withdraw it.
 */
export type RoleplayLabReleaseStatus = 'released' | 'withdrawn' | 'converted';

/**
 * A Roleplay Lab roleplay Ally staff released to organizations. It shows in
 * Learn → Simulations as its `scenarios` shell (engine ROLEPLAY_LAB), so the
 * existing org (`scenario_tenants`) and cohort (`scenario_cohort_restrictions`)
 * controls and Courses work on it. `allTenants` also reaches organizations
 * created later (the shell is `isGlobal`). Withdrawn: hidden from new plays;
 * past sessions keep their history. Not multi-tenant itself: the organizations
 * are the scenario's `scenario_tenants` rows.
 */
@Entity('roleplay_lab_releases')
export class RoleplayLabRelease {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'scenario_id', type: 'int', unique: true })
  scenarioId!: number;

  /** The worker's roleplay id (`app/roleplays/<id>`). */
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80, unique: true })
  roleplayId!: string;

  /** `LAB-001`. */
  @Column({
    name: 'roleplay_code',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  roleplayCode!: string | null;

  @Column({ name: 'all_tenants', type: 'boolean', default: false })
  allTenants!: boolean;

  @Column({ type: 'varchar', length: 16, default: 'released' })
  status!: RoleplayLabReleaseStatus;

  @Column({ name: 'released_by', type: 'int', nullable: true })
  releasedBy!: number | null;

  @Column({ name: 'released_at', type: 'timestamptz', default: () => 'now()' })
  releasedAt!: Date;

  @Column({ name: 'withdrawn_at', type: 'timestamptz', nullable: true })
  withdrawnAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
