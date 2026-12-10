import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { AssistantCopilotRole } from '../enum/assistant-copilot.enum';

/**
 * The copilot transcript, the shape every agent's message table has (see Course Copilot's). The
 * assistant row of the turn that is streaming is checkpointed as it runs (`metadata.streaming`).
 * An Author may delete a message: its text and tool traffic are blanked and the row kept, so the
 * seq stays gapless and the replay skips it.
 */
@Entity('assistant_copilot_messages')
@Index('idx_assistant_copilot_messages_session_seq', ['sessionId', 'seq'], {
  unique: true,
})
export class AssistantCopilotMessage extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  sessionId!: string;

  @Column({ type: 'int' })
  seq!: number;

  @Column({ type: 'varchar', length: 16 })
  role!: AssistantCopilotRole;

  @Column({ type: 'text', nullable: true })
  content?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  toolCalls?: Record<string, any>[] | null;

  @Column({ type: 'jsonb', nullable: true })
  toolResults?: Record<string, any>[] | null;

  /** Assistant: model, receipt, questions, confirmations, tryIts, openSteps. User: answer. */
  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, any> | null;

  /**
   * OX1 D7: whose thread this row is in. Each person sees their own thread; NULL rows (written
   * before D7 without a writer) are in every thread.
   */
  @Column({ type: 'int', nullable: true })
  threadUserId?: number | null;

  /** Who sent a user row, or whose message started an assistant row. */
  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  /** The writer's name as it was, kept after they leave the team. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  authorName?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  deletedBy?: number | null;
}
