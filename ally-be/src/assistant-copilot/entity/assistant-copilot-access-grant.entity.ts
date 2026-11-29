import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Read access to the copilot thread and decision notes an Author grants one Ally staff member for
 * a support case (C1, X2). Time-limited, revocable, and recorded in the change history.
 */
@Entity('assistant_copilot_access_grants')
export class AssistantCopilotAccessGrant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  chatbotId!: string;

  @Column({ type: 'int' })
  staffUserId!: number;

  @Column({ type: 'int' })
  grantedBy!: number;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  revokedBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
