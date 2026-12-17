import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseEntity } from 'src/common/entity/base.entity';
import type { DebriefSessionInput as DebriefSessionInputPayload } from '../util/debrief-session-source.util';

/**
 * What a session's source sent the debrief for it (migration 1995815000000), for a session played
 * somewhere that keeps its own transcript (a Roleplay Lab call). One row per session, written once
 * by `DebriefSessionInputService.submit`; when it exists, the debrief's context and transcript read
 * it instead of the scenario tables (`util/debrief-session-source.util.ts`). Owned by the debrief
 * module: no source writes it directly. Deleted with its session.
 */
@Entity('debrief_session_inputs')
export class DebriefSessionInput extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('debrief_session_inputs_session_uq', { unique: true })
  @Column({ type: 'uuid' })
  scenarioSessionId!: string;

  /** Who sent it (`roleplay_lab`). */
  @Column({ type: 'varchar', length: 40 })
  source!: string;

  /** The transcript, language, skills and risk-cue choice, as normalised on submit. */
  @Column({ type: 'jsonb' })
  input!: DebriefSessionInputPayload;

  /** From the transcript, kept so a list can count without reading it. */
  @Column({ type: 'int', default: 0 })
  learnerTurns!: number;

  @Column({ type: 'int', default: 0 })
  learnerWords!: number;
}
