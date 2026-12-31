import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Storyboard } from '../storyboard/types';

export type StorypotRenderStatus = 'waiting' | 'working' | 'done' | 'failed';

/** Everything the worker needs to make one video, frozen when the video was asked for. */
export interface StorypotRenderPayload {
  storyboard: Storyboard;
  /** Image ingredients the storyboard shows (`ingredient:<id>`). */
  pictures: string[];
  /** The voice for each scene, and when in the video it starts. */
  voice: { sceneId: string; clipId: string; startMs: number }[];
  music: boolean;
}

/**
 * One final video waiting to be made, being made, made, or failed. The Storypot worker
 * claims a row with FOR UPDATE SKIP LOCKED, sends a heartbeat while it works, and a job
 * gets two attempts (rule 13). The credits it holds come back if it fails (rule 14).
 */
@Entity('storypot_render_jobs')
@Index('IDX_storypot_render_jobs_tenant_video', [
  'tenantId',
  'videoId',
  'createdAt',
])
@Index('IDX_storypot_render_jobs_queue', ['status', 'createdAt'])
export class StorypotRenderJob {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 16, default: 'waiting' })
  status!: StorypotRenderStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ name: 'worker_id', type: 'varchar', length: 80, nullable: true })
  workerId?: string | null;

  @Column({ name: 'claimed_at', type: 'timestamp', nullable: true })
  claimedAt?: Date | null;

  @Column({ name: 'heartbeat_at', type: 'timestamp', nullable: true })
  heartbeatAt?: Date | null;

  @Column({ type: 'int', default: 0 })
  progress!: number;

  /** The technical reason, for Ally staff. People on the team see plain words instead. */
  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'jsonb' })
  payload!: StorypotRenderPayload;

  @Column({ name: 'output_key', type: 'varchar', length: 300, nullable: true })
  outputKey?: string | null;

  @Column({ name: 'output_bytes', type: 'int', nullable: true })
  outputBytes?: number | null;

  @Column({ name: 'duration_ms', type: 'int', nullable: true })
  durationMs?: number | null;

  @Column({ name: 'credits_held', type: 'int', default: 0 })
  creditsHeld!: number;

  @Column({ name: 'sample_voice', type: 'boolean', default: false })
  sampleVoice!: boolean;

  @Column({ name: 'requested_by', type: 'int', nullable: true })
  requestedBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ name: 'finished_at', type: 'timestamp', nullable: true })
  finishedAt?: Date | null;
}
