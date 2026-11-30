import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { PlanEventKind } from '../enum/product-planning.enum';

/**
 * One thing that happened to a plan: taken on, handed back, filed, a budget
 * raised, a finding dismissed (PlanEventKind).
 *
 * APPEND-ONLY. No update path exists and none should be added: the timeline
 * and "who decided what" are only trustworthy if rows never change. Hence no
 * updatedAt and no soft delete. Rows go when their session is hard-deleted
 * (the expiry purge of an unfiled draft), by FK cascade.
 *
 * `actorUserId` null means the system did it (an auto-release, a scheduled
 * review). No FK, like createdBy elsewhere.
 */
@Entity('plan_events')
@Index('idx_plan_events_session_at', ['sessionId', 'at'])
@Index('idx_plan_events_opportunity_at', ['opportunityId', 'at'], {
  where: '"opportunityId" IS NOT NULL',
})
export class PlanEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Null for an event about an idea with no plan session (see `opportunityId`). */
  @Column({ type: 'uuid', nullable: true })
  sessionId!: string | null;

  /**
   * The idea the event is about (US-19): set on review decisions, so an idea with no session
   * still has its history. At least one of the two is set (CHK_plan_events_subject).
   */
  @Column({ type: 'uuid', nullable: true })
  opportunityId?: string | null;

  @Column({ type: 'varchar', length: 32, enum: PlanEventKind })
  kind!: PlanEventKind;

  @Column({ type: 'int', nullable: true })
  actorUserId?: number | null;

  /** Kind-specific detail: { from, to } for a stage change, { amountUsd } for a budget raise. */
  @Column({ type: 'jsonb', nullable: true })
  detail?: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  at!: Date;
}
