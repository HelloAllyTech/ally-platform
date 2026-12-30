import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { MiniPrd } from '../generator/mini-prd.rules';
import type { IdeaPageCheck } from '../shelf/idea-page.store';

/** 12-29: the one page of a person's PRD, and what the checks said of it. One row a check. */
@Entity('product_hub_idea_pages')
@Index('idx_product_hub_idea_pages_idea', ['ideaId', 'createdAt'])
export class ProductHubIdeaPage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  /** The version of the interview's PRD it was written from or checked against. */
  @Column({ type: 'int' })
  prdVersion!: number;

  /** Who changed it by hand; null for one the Hub wrote. */
  @Column({ type: 'int', nullable: true })
  editedBy?: number | null;

  @Column({ type: 'jsonb', nullable: true })
  onePage?: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  miniPrd?: MiniPrd | null;

  /** `failed`: nobody judged it, which is not a no. */
  @Column({ type: 'varchar', length: 8, default: 'working' })
  status!: 'working' | 'done' | 'failed';

  @Column({ type: 'boolean', default: false })
  passed!: boolean;

  @Column({ type: 'text', nullable: true })
  fault?: string | null;

  /** The "won't do" statement it breaks. */
  @Column({ type: 'text', nullable: true })
  against?: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  checks!: IdeaPageCheck[];

  @Column({ type: 'double precision', default: 0 })
  capUsd!: number;

  @Column({ type: 'double precision', default: 0 })
  costUsd!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
