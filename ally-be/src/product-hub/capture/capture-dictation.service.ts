import {
  HttpException,
  HttpStatus,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import {
  DICTATION_MAX_BYTES,
  DICTATION_MAX_MS,
} from 'src/product-roadmap/draft/roadmap-dictation.service';
import { RoadmapIdeaTranscriptionService } from 'src/product-roadmap/service/roadmap-idea-transcription.service';

const GRACE_MS = 1_500;

const coded = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ statusCode: status, code, message }, status);

/**
 * The Hub Home mic (chunk 04). Reuses the Roadmap mic's speech to text
 * (`RoadmapIdeaTranscriptionService`: the scribe voice note's OpenAI model, audio in memory only)
 * and its clip limits, but needs only the Hub toggle, not a Roadmap role, and records its usage
 * under `product_hub_dictation`. The words go back to the box; nothing is saved here.
 */
@Injectable()
export class CaptureDictationService {
  private readonly logger = LoggerService.getInstance(
    CaptureDictationService.name,
  );

  constructor(
    private readonly transcription: RoadmapIdeaTranscriptionService,
    private readonly llmUsage: LlmUsageService,
  ) {}

  async dictate(
    userId: number,
    input: { audio: Express.Multer.File | undefined; durationMs: number },
  ): Promise<{ text: string; durationMs: number }> {
    if (!input.audio?.buffer?.length) {
      throw new UnprocessableEntityException('No audio was sent.');
    }
    if (input.audio.size > DICTATION_MAX_BYTES) {
      throw coded(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'clip_too_long',
        'That recording is too large. Clips stop at 2 minutes.',
      );
    }
    const durationMs = Math.round(Number(input.durationMs));
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      throw new UnprocessableEntityException('Say how long the clip is.');
    }
    if (durationMs > DICTATION_MAX_MS + GRACE_MS) {
      throw coded(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'clip_too_long',
        'Clips stop at 2 minutes.',
      );
    }

    let text: string;
    try {
      text = await this.transcription.transcribe(input.audio);
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        throw error;
      }
      throw coded(
        HttpStatus.BAD_GATEWAY,
        'transcription_failed',
        "Couldn't transcribe. Try again.",
      );
    }

    this.llmUsage
      .record({
        service: 'stt',
        provider: 'openai',
        model: this.transcription.modelId,
        task: LlmTask.PRODUCT_HUB_DICTATION,
        audioMs: durationMs,
        metadata: { feature: 'product-hub', userId },
      })
      .catch((error: unknown) =>
        this.logger.warn(
          `[PRODUCT_HUB_DICTATION] usage not recorded: ${(error as Error)?.message}`,
        ),
      );
    return { text, durationMs };
  }
}
