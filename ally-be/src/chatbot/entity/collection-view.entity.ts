import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { ViewDefinition } from '../tables/views';

/**
 * TE1 (ENGINE-SPEC §3.1): a saved filter and sort over one list ("Current updates", "Coming up").
 * `key` is unique per list among views not deleted. `origin` is a template block's provenance.
 */
@Entity('collection_views')
export class CollectionView {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  @Column({ name: 'collection_id', type: 'uuid' })
  collectionId!: string;

  @Column({ type: 'varchar', length: 40 })
  key!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'jsonb' })
  definition!: ViewDefinition & { answers_from?: boolean };

  @Column({ type: 'jsonb', nullable: true })
  origin?: { template: string; version: number | null; block: string } | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
