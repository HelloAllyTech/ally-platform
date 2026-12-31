import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Whether one organisation can use Storypot. No row, or `enabled = false`, means it cannot. */
@Entity('storypot_org_settings')
export class StorypotOrgSettings {
  @PrimaryColumn({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'boolean', default: false })
  enabled!: boolean;

  /** Stricter content checks apply to this organisation's videos (rule 10). */
  @Column({ name: 'strict_checks', type: 'boolean', default: true })
  strictChecks!: boolean;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
