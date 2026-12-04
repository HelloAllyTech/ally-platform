import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  StrategyChangeNote,
  StrategyModelSnapshot,
} from '../type/strategy-agent.type';

/**
 * One published version of the strategy document: the model snapshot, the rendered Markdown,
 * the critic's score and what changed, with provenance. Strategy text lives only here and in
 * the other strategy_* tables, never in the repo (CONTEXT.md rule 2).
 */
@Entity('strategy_document_versions')
export class StrategyDocumentVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', unique: true })
  version!: number;

  @Column({ type: 'jsonb' })
  model!: StrategyModelSnapshot;

  @Column({ type: 'text' })
  markdown!: string;

  /** 0–100 from the critic; null when no critic verdict exists yet (v0). */
  @Column({ type: 'int', nullable: true })
  score?: number | null;

  @Column({ type: 'jsonb', default: () => `'[]'::jsonb` })
  changeSummary!: StrategyChangeNote[];

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}
