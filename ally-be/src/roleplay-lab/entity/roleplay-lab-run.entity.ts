import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { RoleplayLabSignals } from '../service/roleplay-lab-stats';

export type RoleplayLabRunAudience = 'staff' | 'counselor';

/** One line of a run's conversation, as the worker heard and said it. */
export interface RoleplayLabTranscriptLine {
  seq: number;
  /** Seconds since the session started. */
  t: number;
  speaker: 'player' | 'character';
  text: string;
  interrupted: boolean;
}

/** One thing an agent of the roleplay did (the Lab's activity log). */
export interface RoleplayLabActivityEntry {
  seq: number;
  t: number;
  agent: string;
  kind: string;
  text: string;
  data: Record<string, unknown>;
  /** The shared ingredient that did it (`ING-005`), if one did. */
  ingredient?: string;
}

/**
 * The voice the character spoke with in a run: the staff's override for the
 * roleplay (a `scenario_voices` row, with its `id`), or the roleplay's code
 * default as the worker's catalog named it.
 */
export interface RoleplayLabRunVoice {
  source: 'override' | 'default';
  /** The scenario voice's id; an override only. */
  id?: string;
  name: string;
  provider: string;
}

/**
 * One play of a Lab roleplay. Recorded when the session starts; the worker
 * fills in the log (transcript, activity, report, how it ended) when it ends.
 * `ended_at` stays null when no log arrived. A `staff` run is played from the
 * Lab tab and belongs to no organization; a `counselor` run is a released Lab
 * roleplay played from Learn → Simulations, with its organization and the
 * counselor's scenario session (src/roleplay-lab-release/). Text only, never
 * audio.
 */
@Entity('roleplay_lab_runs')
@Index('idx_roleplay_lab_runs_code', ['roleplayCode', 'runNumber'])
@Index('idx_roleplay_lab_runs_user', ['userId', 'runNumber'])
export class RoleplayLabRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** From one sequence across all roleplays: `LAB-001-R12` is unique alone. */
  @Column({ name: 'run_number', type: 'int', insert: false, update: false })
  runNumber!: number;

  @Column({ name: 'roleplay_id', type: 'varchar', length: 80 })
  roleplayId!: string;

  /** Null only for a run started while the worker's catalog had no codes. */
  @Column({
    name: 'roleplay_code',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  roleplayCode!: string | null;

  @Column({ name: 'roleplay_version', type: 'varchar', length: 32 })
  roleplayVersion!: string;

  @Column({ name: 'roleplay_title', type: 'varchar', length: 200 })
  roleplayTitle!: string;

  /** Who played it. Null once that user is deleted. */
  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  @Column({ type: 'varchar', length: 16 })
  language!: string;

  @Index('uq_roleplay_lab_runs_room', { unique: true })
  @Column({ name: 'room_name', type: 'varchar', length: 128 })
  roomName!: string;

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt!: Date | null;

  @Column({ name: 'end_reason', type: 'varchar', length: 80, nullable: true })
  endReason!: string | null;

  @Column({ name: 'duration_s', type: 'real', nullable: true })
  durationS!: number | null;

  @Column({ type: 'jsonb', nullable: true })
  transcript!: RoleplayLabTranscriptLine[] | null;

  @Column({ type: 'jsonb', nullable: true })
  activity!: RoleplayLabActivityEntry[] | null;

  @Column({ type: 'jsonb', nullable: true })
  report!: Record<string, unknown> | null;

  /**
   * A few numbers about the run in one shape for every roleplay (turns, reply
   * times, progress, behaviours, ingredient events, pins), summed by the
   * stats tools. Null for a run without a log, or from an older worker.
   */
  @Column({ type: 'jsonb', nullable: true })
  signals!: RoleplayLabSignals | null;

  /**
   * The voice the character spoke with, recorded at session start. Null for a
   * run from before voices were recorded, or when the worker's catalog named
   * no default voice.
   */
  @Column({ type: 'jsonb', nullable: true })
  voice!: RoleplayLabRunVoice | null;

  /** What the worker cut to fit the log (counts per part), when anything. */
  @Column({ type: 'jsonb', nullable: true })
  trimmed!: Record<string, number> | null;

  /** `staff` (the Lab tab) or `counselor` (a released roleplay, from Learn). */
  @Column({ type: 'varchar', length: 16, default: 'staff' })
  audience!: RoleplayLabRunAudience;

  /** The counselor's organization; null for a staff run. */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId!: string | null;

  /** The counselor's `scenario_sessions` row; null for a staff run. */
  @Column({ name: 'scenario_session_id', type: 'uuid', nullable: true })
  scenarioSessionId!: string | null;

  @Column({ name: 'log_received_at', type: 'timestamptz', nullable: true })
  logReceivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
