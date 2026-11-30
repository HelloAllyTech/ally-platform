import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * The one copilot thread of an assistant (story C1): unique per chatbot, so its Authors and
 * Editors share it. Tenant isolation is the chatbot's: every read goes through the chatbot's
 * membership check first.
 */
@Entity('assistant_copilot_sessions')
export class AssistantCopilotSession extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  chatbotId!: string;

  /** Allocated atomically with each appended message, so seq stays gapless. */
  @Column({ type: 'int', default: 0 })
  lastMessageSeq!: number;

  /** `historySummary` ({ uptoSeq, text }) and pending confirmation cards. */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  metadata!: Record<string, any>;

  /** The stored "Catch me up" summary (C12), rebuilt only when its basis changes. */
  @Column({ type: 'text', nullable: true })
  catchUpText?: string | null;

  /** A hash of the decision notes, history and to-do list the summary was built from. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  catchUpBasis?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  catchUpAt?: Date | null;

  /** The Author's lock on cost-affecting settings (X2): only Authors change them. */
  @Column({ type: 'boolean', default: false })
  costLocked!: boolean;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;
}
