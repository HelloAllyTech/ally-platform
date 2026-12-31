import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { StorypotSuggestionStatus } from '../storypot.constants';

/**
 * A wording change the agent suggests for one scene's spoken words, shown as before and after.
 * Nothing changes unless someone who may edit videos accepts it (rule 2).
 */
@Entity('storypot_suggestions')
@Index('IDX_storypot_suggestions_tenant_video', ['tenantId', 'videoId'])
export class StorypotSuggestion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'video_id', type: 'uuid' })
  videoId!: string;

  @Column({ name: 'scene_id', type: 'varchar', length: 40 })
  sceneId!: string;

  @Column({ type: 'text' })
  before!: string;

  @Column({ type: 'text' })
  after!: string;

  @Column({ type: 'varchar', length: 300, default: '' })
  reason!: string;

  @Column({ type: 'varchar', length: 16, default: 'waiting' })
  status!: StorypotSuggestionStatus;

  @Column({ name: 'decided_by', type: 'int', nullable: true })
  decidedBy?: number | null;

  @Column({ name: 'decided_at', type: 'timestamp', nullable: true })
  decidedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
