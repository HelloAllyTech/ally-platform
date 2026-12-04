import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { StrategyEditKind } from '../enum/strategy-agent.enum';

/**
 * The owner's direct edits (same authority as an answer) and section comments (which become a
 * question or a rewrite proposal) — decision D5.
 */
@Entity('strategy_edits')
@Index('idx_strategy_edits_created', ['createdAt'])
export class StrategyEdit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: StrategyEditKind;

  @Column({ type: 'varchar', length: 60 })
  sectionKey!: string;

  @Column({ type: 'uuid', nullable: true })
  elementId?: string | null;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'text', nullable: true })
  previous?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn()
  createdAt!: Date;
}
