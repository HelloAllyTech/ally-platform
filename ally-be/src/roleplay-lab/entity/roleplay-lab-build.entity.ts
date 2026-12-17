import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Where a build is: being written, waiting for review (its files frozen in a
 * `roleplay_lab_reviews` row, its chat closed), published as a roleplay, or
 * deleted.
 */
export enum RoleplayLabBuildStatus {
  OPEN = 'open',
  IN_REVIEW = 'in_review',
  PUBLISHED = 'published',
  DELETED = 'deleted',
}

/**
 * One Build-tab build: a person's chat with the builder agent, which writes one
 * roleplay. The builder service runs the agent; this row is what survives it — the
 * code reserved for the roleplay (unique across builds, so builds side by side
 * never clash), the conversation as last read, and the roleplay's files as last
 * read once the agent went quiet. Not multi-tenant: the Lab is staff-only.
 */
@Entity('roleplay_lab_builds')
export class RoleplayLabBuild {
  /** The builder service's id for it (8 hex characters). */
  @PrimaryColumn({ type: 'varchar', length: 16 })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  /** The roleplay's code (`LAB-014`), kept for this build alone. */
  @Index('uq_roleplay_lab_builds_code', { unique: true })
  @Column({ type: 'varchar', length: 16 })
  code!: string;

  /** The agent's model, as OpenCode names it (`google/gemini-3.1-pro-preview`). */
  @Column({ type: 'varchar', length: 120 })
  model!: string;

  @Column({ type: 'varchar', length: 16, default: RoleplayLabBuildStatus.OPEN })
  status!: RoleplayLabBuildStatus;

  /** Who started it. Null once that user is deleted. */
  @Column({ name: 'created_by_user_id', type: 'int', nullable: true })
  createdByUserId!: number | null;

  /** Their login, as shown beside the build. */
  @Column({ name: 'created_by', type: 'varchar', length: 255 })
  createdBy!: string;

  /** The roleplay's id once it has one (`ananya-exam-loan`). */
  @Column({ name: 'roleplay_id', type: 'varchar', length: 80, nullable: true })
  roleplayId!: string | null;

  /** The chat as last read from the builder: what each side said. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  turns!: unknown[];

  @Column({
    name: 'cost_usd',
    type: 'numeric',
    precision: 10,
    scale: 4,
    default: 0,
  })
  costUsd!: string;

  /** The roleplay's files as last read while the agent was idle. */
  @Column({ name: 'draft_files', type: 'jsonb', nullable: true })
  draftFiles!: Record<string, BundleFile> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

/** One file of a roleplay: text as is, anything else (its portrait) as base64. */
export interface BundleFile {
  text?: string;
  base64?: string;
}
