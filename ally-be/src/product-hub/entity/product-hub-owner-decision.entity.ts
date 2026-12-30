import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  OwnerDecisionAssignee,
  OwnerDecisionStatus,
} from '../owner-decisions/owner-decisions.constants';

/**
 * 12-15 (plan.md HP11): an idea sent to the product owners for a decision, once its interview is
 * settled. The first owner to decide settles it: Accept (with a person or Builder) makes the
 * Opportunity; Reject (with feedback) closes the idea, and the creator may reopen and send it
 * again as a new round. A rejection's feedback stays here as raw material for the weekly agent.
 * Hub content: never in the repo, the wiki or a PR (rule 1).
 */
@Entity('product_hub_owner_decisions')
@Index('idx_product_hub_owner_decisions_idea', ['ideaId', 'submittedAt'])
export class ProductHubOwnerDecision extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  /** 1 for the first send, then one more each time the creator sends it again. */
  @Column({ type: 'int', default: 1 })
  round!: number;

  @Column({ type: 'int', nullable: true })
  submittedBy?: number | null;

  @Column({ type: 'timestamptz' })
  submittedAt!: Date;

  /** `waiting` until the first decision; one waiting row per idea (partial unique index). */
  @Column({ type: 'varchar', length: 10, default: 'waiting' })
  status!: OwnerDecisionStatus;

  @Column({ type: 'int', nullable: true })
  decidedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  /** On accept: a person builds it, or Builder does. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  assignee?: OwnerDecisionAssignee | null;

  @Column({ type: 'int', nullable: true })
  assigneeUserId?: number | null;

  /** When the assigned person first opened it; their Decisions card goes then. */
  @Column({ type: 'timestamptz', nullable: true })
  assigneeSeenAt?: Date | null;

  /** On reject (required): shown to the creator, kept for the weekly agent. */
  @Column({ type: 'text', nullable: true })
  feedback?: string | null;

  @Column({ type: 'uuid', nullable: true })
  opportunityId?: string | null;

  /** 12-28: the quick reason it was turned down for; `feedback` has it in words. */
  @Column({ type: 'varchar', length: 24, nullable: true })
  reason?: string | null;

  /** 12-28: "Not now": at the back until something new backs it. */
  @Column({ type: 'timestamptz', nullable: true })
  notNowAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  notNowBy?: number | null;

  /** 12-28: what a person's proposal was placed by (an agent's is on its draft). */
  @Column({ type: 'jsonb', nullable: true })
  rank?: Record<string, unknown> | null;

  /** 12-29: a person's idea: the one page that passed the checks and was sent. */
  @Column({ type: 'uuid', nullable: true })
  ideaPageId?: string | null;
}
