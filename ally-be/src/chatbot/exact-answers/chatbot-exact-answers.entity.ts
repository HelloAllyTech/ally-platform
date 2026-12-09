import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ExactAnswer } from './exact-answer';

/**
 * OX1 §3: a good bot's live exact answers (what visitors get). One row per good bot; the list is
 * small and always read whole. The working copy holds the unpublished list
 * (`bot_drafts.draftConfig.exactAnswers`); Publish changes writes it here.
 */
@Entity('chatbot_exact_answers')
export class ChatbotExactAnswers {
  @PrimaryColumn({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  items!: ExactAnswer[];

  @Column({ type: 'int', name: 'updated_by', nullable: true })
  updatedBy?: number | null;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt!: Date;
}
