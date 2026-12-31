import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Platform-wide Storypot settings that Ally staff change: prices, switches (with stop-all),
 * safety rules, styles, templates and model names. The one Storypot table with no
 * organisation ID, because it holds no organisation's data.
 */
@Entity('storypot_settings')
export class StorypotSetting {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  key!: string;

  @Column({ type: 'jsonb' })
  value!: unknown;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
