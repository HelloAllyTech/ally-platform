import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A staff sign-off on one story version of a Lab roleplay (ING-037): someone
 * with Lab access read it and agrees counselors may play it. Given only once
 * every automated check passes for that version. It holds for its story
 * version (major.minor) and story fingerprint: a patch version keeps it, a new
 * minor or major version needs a new one. Append-only; the release gate reads
 * the latest. Not multi-tenant: a roleplay belongs to Ally, not to an
 * organization.
 */
@Entity('roleplay_lab_signoffs')
@Index('idx_roleplay_lab_signoffs_roleplay', ['roleplayId', 'createdAt'])
export class RoleplayLabSignoff {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The worker's roleplay id (`arjun-laid-off`). */
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  /** `LAB-002`. */
  @Column({
    name: 'roleplay_code',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  roleplayCode!: string | null;

  /** The full version it was signed on (`0.2.1`). */
  @Column({ type: 'varchar', length: 32 })
  version!: string;

  /** Major and minor (`0.2`): what the sign-off holds for. */
  @Column({ name: 'story_version', type: 'varchar', length: 16 })
  storyVersion!: string;

  /** The worker's story fingerprint at signing (`sha256:…`). */
  @Column({ name: 'story_fingerprint', type: 'varchar', length: 80 })
  storyFingerprint!: string;

  /** Optional, from the person signing. Staff-only. */
  @Column({ type: 'text', nullable: true })
  note!: string | null;

  /** Who signed. Null once that user is deleted. */
  @Column({ name: 'signed_by', type: 'int', nullable: true })
  signedBy!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
