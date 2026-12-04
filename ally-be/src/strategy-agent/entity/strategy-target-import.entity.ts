import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** One CSV upload to the target list (chunk 12): what it added and which columns it kept. */
@Entity('strategy_target_imports')
export class StrategyTargetImport {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  fileName!: string;

  @Column({ type: 'int', default: 0 })
  rowCount!: number;

  @Column({ type: 'int', default: 0 })
  addedCount!: number;

  /** Rows that matched an organisation already on the list (filled in, never duplicated). */
  @Column({ type: 'int', default: 0 })
  mergedCount!: number;

  /** Rows without a usable name, or past the list's size limit. */
  @Column({ type: 'int', default: 0 })
  skippedCount!: number;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  keptColumns!: string[];

  /** Columns about people, dropped and never stored. */
  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  droppedColumns!: string[];

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
