import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { StorypotWebsiteReadStatus } from '../storypot.constants';

export interface StorypotWebsiteFound {
  colors: string[];
  logoUrl: string | null;
  siteName: string | null;
  pages: { url: string; title: string }[];
  skipped: { url: string; reason: string }[];
}

/** One reading of an organisation's public website. */
@Entity('storypot_website_reads')
@Index('IDX_storypot_website_reads_tenant_created', ['tenantId', 'createdAt'])
export class StorypotWebsiteRead {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 600 })
  url!: string;

  @Column({ type: 'varchar', length: 16, default: 'reading' })
  status!: StorypotWebsiteReadStatus;

  @Column({ type: 'jsonb', nullable: true })
  found?: StorypotWebsiteFound | null;

  /** A plain reason when the reading failed. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  error?: string | null;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
