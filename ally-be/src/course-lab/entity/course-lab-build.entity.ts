import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { AgentMessage } from 'src/llm-agent/type/agent-llm.type';
import { CourseCheckReport, CourseFile } from 'src/track/type/course-file.type';

export enum CourseLabBuildStatus {
  /** The agent is working on the person's last message. */
  WORKING = 'working',
  /** The agent finished its turn; the person's move. */
  WAITING = 'waiting',
  /** The course is loaded as a draft. The person can still talk to the agent. */
  LOADED = 'loaded',
  /** The last turn failed; `error` says why. The person can try again. */
  FAILED = 'failed',
  /** The person stopped the build. */
  STOPPED = 'stopped',
}

/**
 * One Course Lab build: a person's brief, the agent's conversation, and the
 * course file it is writing. Staff-only (the `roleplay_lab` toggle), like a
 * Roleplay Lab build, so not tenant-scoped.
 */
@Entity('course_lab_builds')
@Index('IDX_course_lab_builds_created_at', ['createdAt'])
export class CourseLabBuild extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int', nullable: true })
  createdBy!: number | null;

  @Column({ type: 'text' })
  brief!: string;

  @Column({
    type: 'varchar',
    length: 16,
    default: CourseLabBuildStatus.WORKING,
  })
  status!: CourseLabBuildStatus;

  /** The full conversation as the model sees it, tool traffic included. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  messages!: AgentMessage[];

  /** The course file as the agent last wrote it. */
  @Column({ type: 'jsonb', nullable: true })
  file!: CourseFile | null;

  /** The last check report on `file`. */
  @Column({ type: 'jsonb', nullable: true })
  report!: CourseCheckReport | null;

  /** The draft course the build loaded, once it has. */
  @Column({ type: 'uuid', nullable: true })
  trackId!: string | null;

  /**
   * The draft's fingerprint when the build last loaded or updated it. If the
   * draft's fingerprint differs, a person has edited it since, and the build
   * does not overwrite their edits.
   */
  @Column({ type: 'varchar', length: 64, nullable: true })
  draftFingerprint!: string | null;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  model!: string | null;

  @Column({ type: 'int', default: 0 })
  inputTokens!: number;

  @Column({ type: 'int', default: 0 })
  outputTokens!: number;

  /** Model passes across the whole build, for the spend cap. */
  @Column({ type: 'int', default: 0 })
  passes!: number;
}
