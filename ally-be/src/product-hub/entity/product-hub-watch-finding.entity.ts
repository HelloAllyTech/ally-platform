import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 12-30: what the Hub agent found out about a watched organisation: a dated change with its source,
 * or a closer look (`dive`) someone, or the agent itself, asked for. Hub content: database only.
 */
@Entity('product_hub_watch_findings')
@Index('idx_product_hub_watch_findings_item', ['itemId', 'createdAt'])
export class ProductHubWatchFinding {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  itemId!: string;

  @Column({ type: 'varchar', length: 8 })
  kind!: 'change' | 'dive';

  @Column({ type: 'varchar', length: 8, default: 'done' })
  status!: 'waiting' | 'working' | 'done' | 'failed';

  /** The day a change happened. */
  @Column({ type: 'date', nullable: true })
  day?: string | null;

  @Column({ type: 'boolean', default: false })
  big!: boolean;

  @Column({ type: 'varchar', length: 300, nullable: true })
  question?: string | null;

  @Column({ type: 'text', default: '' })
  text!: string;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  sources!: { url: string; title: string }[];

  /** Null: the agent asked. */
  @Column({ type: 'int', nullable: true })
  askedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
