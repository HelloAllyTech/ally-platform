import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { WatchKind } from '../watch-list/watch.rules';

/**
 * 12-30: an organisation or place outside Ally the Hub agent looks at once a week. One taken off is
 * kept (`removedAt`), so the agent never adds it again. Hub content: database only.
 */
@Entity('product_hub_watch_items')
export class ProductHubWatchItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 12 })
  kind!: WatchKind;

  @Column({ type: 'varchar', length: 300, nullable: true })
  url?: string | null;

  @Column({ type: 'varchar', length: 300, default: '' })
  why!: string;

  @Column({ type: 'int', nullable: true })
  addedBy?: number | null;

  @Column({ type: 'boolean', default: false })
  byAgent!: boolean;

  /** The last check that worked. */
  @Column({ type: 'timestamptz', nullable: true })
  checkedAt?: Date | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextCheckAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  removedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
