import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * When each member last opened the copilot (C12 "Since you last looked"). Private to that member:
 * no route returns another member's row.
 */
@Entity('assistant_copilot_visits')
export class AssistantCopilotVisit {
  @PrimaryColumn({ type: 'uuid' })
  chatbotId!: string;

  @PrimaryColumn({ type: 'int' })
  userId!: number;

  @Column({ type: 'timestamptz' })
  lastVisitAt!: Date;

  /** The visit before the latest, so "since you last looked" survives the visit that reads it. */
  @Column({ type: 'timestamptz', nullable: true })
  previousVisitAt?: Date | null;
}
