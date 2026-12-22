import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type RoleplayLabReleaseAction =
  | 'released'
  | 'withdrawn'
  | 'organizations_changed'
  | 'audience_changed'
  | 'debrief_changed'
  | 'converted';

/**
 * One change to a Lab roleplay's release: released, withdrawn, its
 * organizations changed, who in one organization may see it, or whether
 * counselors get a debrief. Append-only;
 * `tenantId` is set for a change inside one organization.
 */
@Entity('roleplay_lab_release_events')
@Index('idx_roleplay_lab_release_events_scenario', ['scenarioId', 'createdAt'])
export class RoleplayLabReleaseEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'scenario_id', type: 'int' })
  scenarioId!: number;

  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  @Column({ type: 'varchar', length: 32 })
  action!: RoleplayLabReleaseAction;

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  detail!: Record<string, unknown>;

  @Column({ name: 'actor_id', type: 'int', nullable: true })
  actorId!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
