import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';

/**
 * One change to an assistant, in the one format settings and knowledge share (G4, C7): the Undo
 * toast and the History timeline read from here. Undo writes a new event (`undoes`) and marks the
 * original (`undoneBy`); restoring an older value is a new event too, so the history stays honest.
 */
@Entity('assistant_change_events')
@Index('idx_assistant_change_events_chatbot_at', ['chatbotId', 'at'])
export class AssistantChangeEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  chatbotId!: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  at!: Date;

  @Column({ type: 'varchar', length: 16 })
  area!: ChangeArea;

  @Column({ type: 'varchar', length: 16 })
  origin!: ChangeOrigin;

  @Column({ type: 'varchar', length: 16 })
  actor!: ChangeActor;

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  /** The config registry's field name; null for a knowledge operation. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  field?: string | null;

  /** The field as a person names it ("Greeting"). */
  @Column({ type: 'varchar', length: 200, nullable: true })
  label?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  before?: unknown;

  @Column({ type: 'jsonb', nullable: true })
  after?: unknown;

  /** One line for the toast and the History ("Greeting updated"). */
  @Column({ type: 'text' })
  summary!: string;

  @Column({ type: 'text', nullable: true })
  reason?: string | null;

  /** Set when the change raises cost (model, retrieval depth, user limits). */
  @Column({ type: 'text', nullable: true })
  costNote?: string | null;

  @Column({ type: 'varchar', length: 16, default: ChangeState.LIVE })
  state!: ChangeState;

  /** Groups the events of one knowledge operation, undone together. */
  @Column({ type: 'uuid', nullable: true })
  operationId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  undoes?: string | null;

  @Column({ type: 'uuid', nullable: true })
  undoneBy?: string | null;

  @Column({ type: 'uuid', nullable: true })
  copilotMessageId?: string | null;

  /** Knowledge drill-down (chunk ids), or anything else a producer needs to undo it. */
  @Column({ type: 'jsonb', nullable: true })
  detail?: Record<string, unknown> | null;
}
