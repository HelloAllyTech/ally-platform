import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A briefing pack a builder was given (`BRF-7`): which lessons, for what query. When the build is
 * scored, `passed` / `total` are added, which is what per-lesson impact is computed from. Holds
 * ids and numbers only, never lesson text.
 */
@Entity('roleplay_lab_briefings')
@Index('uq_roleplay_lab_briefings_number', ['number'], { unique: true })
export class RoleplayLabBriefing {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', insert: false, update: false })
  number!: number;

  @Column({ type: 'varchar', length: 40, nullable: true })
  subject!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  query!: Record<string, unknown>;

  @Column({ name: 'lesson_refs', type: 'jsonb', default: () => "'[]'::jsonb" })
  lessonRefs!: string[];

  @Column({ name: 'key_id', type: 'varchar', length: 64, nullable: true })
  keyId!: string | null;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  @Column({ type: 'int', nullable: true })
  passed!: number | null;

  @Column({ type: 'int', nullable: true })
  total!: number | null;

  @Column({ name: 'outcome_note', type: 'text', nullable: true })
  outcomeNote!: string | null;

  @Column({ name: 'outcome_at', type: 'timestamptz', nullable: true })
  outcomeAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
