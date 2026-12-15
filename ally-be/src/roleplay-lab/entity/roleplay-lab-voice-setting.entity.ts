import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * The voice staff chose for a Lab roleplay, in place of its code default (the
 * roleplay's `VoiceSpec` in ally-ai-learn). One row per roleplay; no row means
 * the code default. Used from the next call: session start puts the voice in
 * the worker's dispatch. Every change is also kept in
 * `roleplay_lab_voice_changes`. Not multi-tenant: the Lab is staff-only.
 */
@Entity('roleplay_lab_voice_settings')
export class RoleplayLabVoiceSetting {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The roleplay's id in the worker's registry (`priya-exam-anxiety`). */
  @Index('uq_roleplay_lab_voice_settings_roleplay', { unique: true })
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  /** A `scenario_voices` row (English, active when chosen). */
  @Column({ name: 'scenario_voice_id', type: 'uuid' })
  scenarioVoiceId!: string;

  /** Who chose it. Null once that user is deleted. */
  @Column({ name: 'updated_by_user_id', type: 'int', nullable: true })
  updatedByUserId!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
