import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Piece 10 (12-18): what the Hub agent's monthly learning job proposes, and the "Could this be a
 * strategy?" cards. `bar`: a new evidence bar; `source_weight`: how much one source counts when
 * ranking; `theme_bucket`: moving a theme between lane, emerging and out; `strategy`: an emerging
 * theme that earned promotion. A product owner confirms (`applied`, `made_bet`) or declines
 * (`dismissed`, `not_strategy`, `not_yet` until `askAgainAt`); the job never changes anything
 * alone, and never the bucket ratio. Hub content (rule 1).
 */
export type AgentProposalKind =
  | 'bar'
  | 'source_weight'
  | 'theme_bucket'
  | 'strategy'
  /** A lane with nothing accepted for Settings' weeks, reported to Strategy (migration 1996240000000). */
  | 'lane_silent'
  /** One row a learning pass (migration 1996240000000). */
  | 'learning';

@Entity('product_hub_agent_proposals')
@Index('idx_product_hub_agent_proposals_status', ['status', 'createdAt'])
export class ProductHubAgentProposal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: AgentProposalKind;

  /** The setting, source or theme key it is about. */
  @Column({ type: 'varchar', length: 120 })
  subject!: string;

  /** Current and proposed values, and the evidence (counts by signal mix). */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  payload!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 16, default: 'proposed' })
  status!:
    | 'proposed'
    | 'applied'
    | 'dismissed'
    | 'not_yet'
    | 'made_bet'
    | 'not_strategy';

  @Column({ type: 'timestamptz', nullable: true })
  askAgainAt?: Date | null;

  /** A `strategy` card made a bet: the Strategy Agent card it filed. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  strategyCardId?: string | null;

  @Column({ type: 'integer', nullable: true })
  decidedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
