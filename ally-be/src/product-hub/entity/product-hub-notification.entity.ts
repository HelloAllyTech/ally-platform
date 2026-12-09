import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { HubNotificationKind } from '../needs-you/needs-you.constants';

/**
 * The Hub's own updates (chunk 07): a card passed to you, sent back to you, your passed card
 * answered, a reminder, a card no longer needed; and (chunk 08) your idea is an Opportunity, you
 * lead one, or you choose one's leader. Shown under Needs you. The platform's shared
 * notification tables are not written while the Hub is Dark (CONTEXT rule 9).
 */
@Entity('product_hub_notifications')
@Index('idx_product_hub_notifications_user', ['userId', 'createdAt'])
export class ProductHubNotification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'varchar', length: 20 })
  kind!: HubNotificationKind;

  @Column({ type: 'uuid', nullable: true })
  ideaId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  questionId?: string | null;

  @Column({ type: 'int', nullable: true })
  actorUserId?: number | null;

  /**
   * The Opportunity an Opportunity update (`opportunity`, `leading`, `choose_leader`) is about, so
   * Needs you links to that exact one. Null on other updates and on rows written before it.
   */
  @Column({ type: 'uuid', nullable: true })
  opportunityId?: string | null;

  @Column({ type: 'varchar', length: 300 })
  text!: string;

  @Column({ type: 'timestamptz', nullable: true })
  readAt?: Date | null;

  /** Chunk 08: when the daily email carried this update (Opportunity updates only). */
  @Column({ type: 'timestamptz', nullable: true })
  emailedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
