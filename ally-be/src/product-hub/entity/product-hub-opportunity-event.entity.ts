import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { OpportunityEventKind } from '../opportunities/opportunities.constants';

/** What happened to an Opportunity: generated, moved back, returned, leader chosen or changed. */
@Entity('product_hub_opportunity_events')
@Index('idx_product_hub_opportunity_events_opp', ['opportunityId', 'createdAt'])
export class ProductHubOpportunityEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: OpportunityEventKind;

  @Column({ type: 'int', nullable: true })
  actorUserId?: number | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  detail!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
