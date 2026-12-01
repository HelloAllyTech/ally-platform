import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HandbookVisibility } from '../enum/handbook.enum';

/** One book. `ai` is the first; the engine is generic so another is just another row. */
@Entity('handbooks')
export class Handbook {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  slug!: string;

  @Column({ type: 'text' })
  title!: string;

  @Column({ type: 'text', default: '' })
  tagline!: string;

  @Column({ name: 'about_text', type: 'text', default: '' })
  aboutText!: string;

  /** Nothing is public until staff switch the book live. */
  @Column({ type: 'varchar', length: 10, default: HandbookVisibility.HIDDEN })
  visibility!: HandbookVisibility;

  @Column({ type: 'varchar', length: 24, default: 'balanced' })
  voice!: string;

  /** Source to get the next `Document N` label from; bumped under a row lock. */
  @Column({ name: 'label_counter', type: 'int', default: 0 })
  labelCounter!: number;

  /** The "Start here" path: chapter node ids in prerequisite order, rebuilt each version. */
  @Column({
    name: 'start_path_node_ids',
    type: 'uuid',
    array: true,
    default: () => "'{}'",
  })
  startPathNodeIds!: string[];

  @Column({ name: 'new_window_days', type: 'int', default: 30 })
  newWindowDays!: number;

  @Column({ name: 'nudge_after_documents', type: 'int', default: 5 })
  nudgeAfterDocuments!: number;

  @Column({
    name: 'default_cap_usd',
    type: 'numeric',
    precision: 10,
    scale: 2,
    default: 10,
  })
  defaultCapUsd!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
