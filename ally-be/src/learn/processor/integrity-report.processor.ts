import { Injectable } from '@nestjs/common';
import { ScenarioSessionService } from '../service/scenario-session.service';
import {
  LearnIntegrityReportData,
  LearnMessageAndEventMessage,
} from '../interface/learn-message.interface';
import { BaseEventProcessor } from 'src/ai/processors/base-processor.interface';
import { LoggerService } from 'src/logger/logger.service';
import { PROCESSOR_EVENT_TYPES } from 'src/ai/constants/processor.constants';

const LEVELS = new Set(['clear', 'watch', 'flagged']);
/** Defensive caps: the monitor emits a handful of short signals, never more. */
const MAX_SIGNALS = 10;
const MAX_DETAIL_CHARS = 500;

/**
 * Persists the live integrity monitor's read on a session (message_type
 * "integrity_report", from ally-ai-learn). Flag for review only: this is the durable
 * copy admins read in the roleplay session log, and nothing about the learner's
 * session depends on it. Mirrors SupervisorNoteProcessor: resolve the session by
 * room_id, skip previews, drop quietly when the session is gone.
 *
 * Bad payloads are dropped with a warning rather than thrown — a malformed advisory
 * report must not fail the SQS message and retry forever.
 */
@Injectable()
export class IntegrityReportProcessor extends BaseEventProcessor {
  private readonly logger = LoggerService.getInstance(
    IntegrityReportProcessor.name,
  );

  constructor(private readonly scenarioSessionService: ScenarioSessionService) {
    super();
  }

  getEventType(): string {
    return PROCESSOR_EVENT_TYPES.INTEGRITY_REPORT;
  }

  async process(data: LearnMessageAndEventMessage): Promise<void> {
    const { room_id, data: learnData } = data;
    const report = learnData?.integrity_report;

    // Previews are ephemeral and have no persisted session — skip quietly.
    if (room_id.startsWith('preview-')) {
      return;
    }

    const cleaned = this.validate(report);
    if (!cleaned) {
      this.logger.warn(
        `Integrity report payload unusable for room: ${room_id}`,
      );
      return;
    }

    try {
      const scenarioSession =
        await this.scenarioSessionService.getScenarioSessionByRoomIdOrNull(
          room_id,
        );

      if (!scenarioSession) {
        // The session row may be gone (a report racing teardown) or this is a
        // non-session room. Advisory data: drop it rather than fail the message.
        this.logger.warn(
          `Scenario session not found for integrity report: ${room_id}`,
        );
        return;
      }

      await this.scenarioSessionService.addIntegrityReport(
        scenarioSession,
        cleaned,
      );
      this.logger.debug(
        `Integrity report saved: session=${scenarioSession.id} ` +
          `level=${cleaned.level} score=${cleaned.score} seq=${cleaned.seq} ` +
          `final=${String(cleaned.final)}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process integrity report for ${room_id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    }
  }

  /** Returns a clamped, trimmed copy, or null when the payload is not storable. */
  private validate(
    report: LearnIntegrityReportData | undefined,
  ): LearnIntegrityReportData | null {
    if (!report || !LEVELS.has(report.level)) return null;
    // seq is the ordering key for the guarded upsert — without one a report cannot
    // be stored safely, so drop it rather than inventing a position.
    if (!Number.isInteger(report.seq) || report.seq < 1) return null;
    const score = Number(report.score);
    if (!Number.isFinite(score)) return null;

    const signals = (Array.isArray(report.signals) ? report.signals : [])
      .slice(0, MAX_SIGNALS)
      .map((s) => ({
        name: String(s?.name ?? '').slice(0, 80),
        strength: Number(s?.strength) || 0,
        points: Number(s?.points) || 0,
        detail: String(s?.detail ?? '').slice(0, MAX_DETAIL_CHARS),
      }));

    return {
      ...report,
      score: Math.min(100, Math.max(0, score)),
      signals,
    };
  }
}
