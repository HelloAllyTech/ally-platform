import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One change of a Lab roleplay's voice: who, when, from which voice to which.
 * A null voice is the roleplay's code default. Append-only. The voice ids are
 * kept without a foreign key, so a change still reads after its voice row is
 * gone (and null keeps meaning "the code default").
 */
@Entity('roleplay_lab_voice_changes')
@Index('idx_roleplay_lab_voice_changes_roleplay', ['roleplayId', 'createdAt'])
export class RoleplayLabVoiceChange {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  /** The voice before; null for the code default. */
  @Column({ name: 'old_voice_id', type: 'uuid', nullable: true })
  oldVoiceId!: string | null;

  /** The voice after; null for back to the code default. */
  @Column({ name: 'new_voice_id', type: 'uuid', nullable: true })
  newVoiceId!: string | null;

  /** Who changed it. Null once that user is deleted. */
  @Column({ name: 'changed_by_user_id', type: 'int', nullable: true })
  changedByUserId!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
