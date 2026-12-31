import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  StorypotIngredientKind,
  StorypotIngredientStatus,
} from '../storypot.constants';

/** Shape of `content` for the one `theme` ingredient an organisation has. */
export interface StorypotThemeContent {
  logoIngredientId?: string | null;
  colors?: { primary?: string; secondary?: string; accent?: string };
  style?: 'paper' | 'blocks';
  characterStyle?: string;
  voice?: string;
  music?: string;
  tone?: string;
}

/**
 * Something an organisation gave Storypot to make videos from: its theme, knowledge
 * (notes, documents, website pages), data with its source, images, scripts, and rules on
 * what never to say. The text here is content, never instructions to the agent (rule 4).
 */
@Entity('storypot_ingredients')
@Index('IDX_storypot_ingredients_tenant_kind', ['tenantId', 'kind'])
export class StorypotIngredient {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: StorypotIngredientKind;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  /** Typed or extracted text. */
  @Column({ type: 'text', nullable: true })
  text?: string | null;

  /** Where a fact or page came from: a link or a plain description. Required for `data`. */
  @Column({ type: 'varchar', length: 600, nullable: true })
  source?: string | null;

  /** Structured content; for `theme` see StorypotThemeContent. */
  @Column({ type: 'jsonb', nullable: true })
  content?: Record<string, unknown> | null;

  @Column({ name: 'file_key', type: 'varchar', length: 400, nullable: true })
  fileKey?: string | null;

  @Column({ name: 'file_name', type: 'varchar', length: 200, nullable: true })
  fileName?: string | null;

  /** The type found by reading the file's first bytes, not the one the browser claimed. */
  @Column({ name: 'file_mime', type: 'varchar', length: 100, nullable: true })
  fileMime?: string | null;

  @Column({ name: 'file_bytes', type: 'int', nullable: true })
  fileBytes?: number | null;

  @Column({ type: 'varchar', length: 16, default: 'ready' })
  status!: StorypotIngredientStatus;

  /** Why it is held, in plain words. Never the private detail itself. */
  @Column({ name: 'hold_reason', type: 'varchar', length: 300, nullable: true })
  holdReason?: string | null;

  /** The Owner who looked at a held item and said it holds no private details. */
  @Column({ name: 'released_by', type: 'int', nullable: true })
  releasedBy?: number | null;

  @Column({ name: 'released_at', type: 'timestamp', nullable: true })
  releasedAt?: Date | null;

  /** The website read that produced this ingredient, when one did. */
  @Column({ name: 'website_read_id', type: 'uuid', nullable: true })
  websiteReadId?: string | null;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
