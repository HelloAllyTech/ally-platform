import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type StorypotVideoEventKind =
  | 'approved'
  | 'changes_asked'
  | 'claim_confirmed';

/** The record of who approved a video, who asked for changes and who confirmed a claim. Never updated. */
@Entity('storypot_video_events')
@Index('IDX_storypot_video_events_tenant_video', [
  'tenantId',
  'videoId',
  'createdAt',
])
export class StorypotVideoEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 24 })
  kind!: StorypotVideoEventKind;

  @Column({ type: 'varchar', length: 700, default: '' })
  note!: string;

  @Column({ name: 'actor_user_id', type: 'int', nullable: true })
  actorUserId?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
