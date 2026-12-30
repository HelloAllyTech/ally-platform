import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 12-29: what a product owner asked about a PRD on the shelf (`question`, with the answer) or
 * changed in it (`edit`, with what it said before in `detail`). Hub content: database only.
 */
@Entity('product_hub_draft_talk')
@Index('idx_product_hub_draft_talk_draft', ['draftId', 'createdAt'])
export class ProductHubDraftTalk {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  draftId!: string;

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  @Column({ type: 'varchar', length: 8 })
  kind!: 'question' | 'edit';

  @Column({ type: 'varchar', length: 2000 })
  body!: string;

  @Column({ type: 'varchar', length: 8, default: 'done' })
  status!: 'working' | 'done' | 'failed';

  @Column({ type: 'text', nullable: true })
  reply?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  detail?: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
