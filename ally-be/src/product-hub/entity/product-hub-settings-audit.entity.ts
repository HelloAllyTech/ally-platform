import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ProductHubAuditArea } from '../constants/product-hub.constants';

/** One Settings edit: who, when, what. Written in the same transaction as the edit. */
@Entity('product_hub_settings_audit')
export class ProductHubSettingsAudit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  area!: ProductHubAuditArea;

  @Column({ type: 'varchar', length: 40 })
  action!: string;

  /** The piece, type, tag or decision key the edit was about. */
  @Column({ type: 'varchar', length: 60, nullable: true })
  targetId?: string | null;

  /** The criteria or matrix version the edit created. */
  @Column({ type: 'int', nullable: true })
  version?: number | null;

  /** Settings fields before and after (process wording only, never idea content). */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  detail!: Record<string, unknown>;

  @Column({ type: 'int' })
  actorUserId!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
