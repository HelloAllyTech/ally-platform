import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import {
  DebriefSessionInput,
  InvalidSessionInputError,
  learnerCounts,
  normaliseSessionInput,
} from '../util/debrief-session-source.util';

/** What `submit` did: stored the input, or found one already there (a repeat). */
export interface SubmitSessionInputResult {
  stored: boolean;
  learnerTurns: number;
}

/**
 * The debrief module's one entry point for a session played somewhere that
 * keeps its own transcript (a Roleplay Lab call): its source sends what a
 * debrief needs — the transcript, language, skills practised and an optional
 * risk-cue choice — before it marks the session completed, and the usual
 * completion event starts the debrief, which then reads this input
 * (`util/debrief-session-source.util.ts`).
 *
 * Idempotent: the first input for a session is kept and a repeat (a run log
 * that arrived twice) changes nothing, so a debrief never reads two versions.
 * Tenant-scoped: the session must belong to the organisation given. Never
 * logs session text.
 */
@Injectable()
export class DebriefSessionInputService {
  private readonly logger = LoggerService.getInstance(
    DebriefSessionInputService.name,
  );

  constructor(private readonly dataSource: DataSource) {}

  async submit(
    scenarioSessionId: string,
    tenantId: string,
    raw: DebriefSessionInput,
  ): Promise<SubmitSessionInputResult> {
    let input: DebriefSessionInput;
    try {
      input = normaliseSessionInput(raw);
    } catch (e) {
      if (e instanceof InvalidSessionInputError) {
        throw new BadRequestException(`Debrief input refused: ${e.message}`);
      }
      throw e;
    }
    const [session] = await this.dataSource.query(
      `SELECT 1 AS ok FROM scenario_sessions WHERE id = $1 AND tenant_id = $2`,
      [scenarioSessionId, tenantId],
    );
    if (!session) throw new NotFoundException('Session not found');
    const counts = learnerCounts(input.turns);
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `INSERT INTO debrief_session_inputs
         (tenant_id, "scenarioSessionId", source, input, "learnerTurns", "learnerWords")
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       ON CONFLICT ("scenarioSessionId") DO NOTHING
       RETURNING id`,
      [
        tenantId,
        scenarioSessionId,
        input.source,
        JSON.stringify(input),
        counts.turns,
        counts.words,
      ],
    );
    const stored = (rows?.length ?? 0) > 0;
    this.logger.info(
      `[debrief] session input from ${input.source} for session ${scenarioSessionId}: ${stored ? 'stored' : 'already there'} (${counts.turns} learner turns, ${input.skills.length} skills)`,
    );
    return { stored, learnerTurns: counts.turns };
  }
}
