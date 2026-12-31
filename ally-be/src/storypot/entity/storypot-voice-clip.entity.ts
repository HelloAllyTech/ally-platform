import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * The spoken voice for one piece of narration, kept so the same words in the same voice are
 * never paid for twice. `hash` covers the words, language, voice and mode, so a silent
 * sample-mode clip is never mistaken for a real one.
 */
@Entity('storypot_voice_clips')
@Index('UQ_storypot_voice_clips_tenant_hash', ['tenantId', 'hash'], {
  unique: true,
})
export class StorypotVoiceClip {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 64 })
  hash!: string;

  @Column({ type: 'varchar', length: 8 })
  language!: string;

  @Column({ type: 'varchar', length: 60 })
  voice!: string;

  @Column({ type: 'varchar', length: 8 })
  mode!: 'sample' | 'live';

  @Column({ type: 'varchar', length: 40 })
  provider!: string;

  @Column({ type: 'varchar', length: 80 })
  model!: string;

  @Column({ type: 'int' })
  characters!: number;

  @Column({ name: 'duration_ms', type: 'int' })
  durationMs!: number;

  @Column({ name: 'storage_key', type: 'varchar', length: 300 })
  storageKey!: string;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
