import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { DecisionNoteSource } from '../enum/assistant-copilot.enum';

/**
 * A decision the copilot keeps (C8): "Formal tone: the audience is lawyers". Authors and Editors
 * see, edit and delete them; Responders never. Soft-deleted, so a catch-up built from a note can
 * still say where a line came from.
 */
@Entity('assistant_copilot_decision_notes')
export class AssistantCopilotDecisionNote extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  chatbotId!: string;

  @Column({ type: 'text' })
  text!: string;

  @Column({ type: 'text', nullable: true })
  reason?: string | null;

  @Column({ type: 'varchar', length: 16, default: DecisionNoteSource.COPILOT })
  source!: DecisionNoteSource;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ type: 'int', nullable: true })
  updatedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
