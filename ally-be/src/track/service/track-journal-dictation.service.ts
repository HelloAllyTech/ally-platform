import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { PostHog } from 'posthog-node';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import { userDistinctId } from 'src/posthog/posthog.util';
import { RoadmapIdeaTranscriptionService } from 'src/product-roadmap/service/roadmap-idea-transcription.service';
import { TRACK_ANALYTICS_EVENTS } from '../constants/track-analytics.constants';
import { TrackItemType } from '../type/track.type';
import { TrackEnrollmentService } from './track-enrollment.service';

/** A spoken journal answer stops at 2 minutes; a little grace for the recorder's own timing. */
export const JOURNAL_DICTATION_MAX_MS = 120_000;
const JOURNAL_DICTATION_GRACE_MS = 1_500;
/** Two minutes of any browser or phone codec fits well inside this. */
export const JOURNAL_DICTATION_MAX_BYTES = 10 * 1024 * 1024;

const coded = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ statusCode: status, code, message }, status);

/**
 * Speaking a journal answer (OPP-0628): one short clip becomes text in the
 * prompt's answer box, which the learner can read, edit and then submit as
 * usual. Nothing else about a journal changes: the answer is still text.
 *
 * The clip is held in memory for this request only. It is never written to
 * disk, S3 or the database, and the words are not logged. Same OpenAI
 * transcription path as the scribe's voice notes and roadmap dictation; the
 * language is auto-detected, because learners mix Hindi and English.
 */
@Injectable()
export class TrackJournalDictationService {
  private readonly logger = LoggerService.getInstance(
    TrackJournalDictationService.name,
  );

  constructor(
    private readonly trackEnrollmentService: TrackEnrollmentService,
    private readonly transcription: RoadmapIdeaTranscriptionService,
    private readonly llmUsage: LlmUsageService,
    private readonly posthog: PostHog,
  ) {}

  async dictate(
    trackItemId: string,
    input: { audio: Express.Multer.File | undefined; durationMs: unknown },
  ): Promise<{ text: string }> {
    if (!input.audio?.buffer?.length) {
      throw new BadRequestException('No audio was sent.');
    }
    if (input.audio.size > JOURNAL_DICTATION_MAX_BYTES) {
      throw coded(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'clip_too_long',
        'That recording is too long. Recordings stop at 2 minutes.',
      );
    }
    const durationMs = Math.round(Number(input.durationMs));
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      throw new BadRequestException('Say how long the recording is.');
    }
    if (durationMs > JOURNAL_DICTATION_MAX_MS + JOURNAL_DICTATION_GRACE_MS) {
      throw coded(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'clip_too_long',
        'Recordings stop at 2 minutes.',
      );
    }

    // Only someone who may write this journal may speak into it.
    const { item, progress } =
      await this.trackEnrollmentService.getPermittedItemProgress(trackItemId);
    if (item.type !== TrackItemType.JOURNAL) {
      throw new BadRequestException('This component is not a journal');
    }

    let text: string;
    try {
      text = await this.transcription.transcribe(
        input.audio,
        'JOURNAL_DICTATION',
      );
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        throw error;
      }
      this.captureJournalDictation(progress.userId, item.id, durationMs, {
        status: 'failed',
        failure_reason: 'transcription_failed',
      });
      throw coded(
        HttpStatus.BAD_GATEWAY,
        'transcription_failed',
        "Couldn't turn that into text. Try again.",
      );
    }

    void this.llmUsage.record({
      service: 'stt',
      provider: 'openai',
      model: this.transcription.modelId,
      task: LlmTask.COURSE_JOURNAL_DICTATION,
      audioMs: durationMs,
      metadata: {
        feature: 'course-journal',
        userId: progress.userId,
        trackItemId: item.id,
      },
    });
    this.captureJournalDictation(progress.userId, item.id, durationMs, {
      status: 'success',
    });
    return { text };
  }

  /** Analytics must never fail the transcription request. */
  private captureJournalDictation(
    userId: number,
    itemId: string,
    durationMs: number,
    outcome: { status: 'success' | 'failed'; failure_reason?: string },
  ): void {
    try {
      this.posthog.capture({
        distinctId: userDistinctId(userId),
        event: TRACK_ANALYTICS_EVENTS.JOURNAL_DICTATION_COMPLETED,
        properties: {
          item_id: itemId,
          duration_ms: durationMs,
          ...outcome,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to capture ${TRACK_ANALYTICS_EVENTS.JOURNAL_DICTATION_COMPLETED} in PostHog: ${error}`,
      );
    }
  }
}
