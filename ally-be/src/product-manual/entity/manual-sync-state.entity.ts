import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Per repo: the newest master commit whose predecessors are all queued. Only the reconcile advances it. */
@Entity('manual_sync_state')
export class ManualSyncState {
  @PrimaryColumn({ type: 'varchar', length: 100 })
  repo!: string;

  @Column({ name: 'last_sha', type: 'varchar', length: 40 })
  lastSha!: string;

  @Column({ name: 'checked_at', type: 'timestamptz', default: () => 'now()' })
  checkedAt!: Date;
}
