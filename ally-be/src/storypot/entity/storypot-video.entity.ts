import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  StorypotAiMode,
  StorypotStartKind,
  StorypotVideoStatus,
} from '../storypot.constants';

/**
 * One video an organisation is making. What it shows is in its versions; this row holds what
 * stays true across them, and which version is current and which (if any) is approved.
 */
@Entity('storypot_videos')
@Index('IDX_storypot_videos_tenant_updated', ['tenantId', 'updatedAt'])
export class StorypotVideo {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  @Column({ name: 'start_kind', type: 'varchar', length: 16 })
  startKind!: StorypotStartKind;

  @Column({ name: 'template_id', type: 'varchar', length: 40, nullable: true })
  templateId?: string | null;

  @Column({ type: 'varchar', length: 8, default: 'en' })
  language!: 'en' | 'hi';

  @Column({ type: 'varchar', length: 16, default: 'paper' })
  style!: 'paper' | 'blocks';

  /** The organisation's own script exactly as they gave it. Never changed by anyone. */
  @Column({ name: 'original_script', type: 'text', nullable: true })
  originalScript?: string | null;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status!: StorypotVideoStatus;

  @Column({ name: 'current_version', type: 'int', default: 1 })
  currentVersion!: number;

  @Column({ name: 'approved_version', type: 'int', nullable: true })
  approvedVersion?: number | null;

  @Column({ name: 'approved_by', type: 'int', nullable: true })
  approvedBy?: number | null;

  @Column({ name: 'approved_at', type: 'timestamp', nullable: true })
  approvedAt?: Date | null;

  /** Whether the scenes were first made by Claude (`live`) or by sample answers (`sample`). */
  @Column({ name: 'ai_mode', type: 'varchar', length: 8, default: 'sample' })
  aiMode!: StorypotAiMode;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
