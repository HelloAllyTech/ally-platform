import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { ConfigurationException } from 'src/exception/configuration.exception';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  HANDBOOK_EMBEDDING_BATCH,
  HANDBOOK_EMBEDDING_DIMENSIONS,
  HANDBOOK_EMBEDDING_MODEL,
} from '../constants/handbook.constants';
import { normalise } from '../util/vector.util';

/**
 * Text to unit-length vectors, for clustering and for matching new key points to existing chapters.
 * Text-embedding-3 can return fewer dimensions; 512 keeps 150 documents of key points in memory.
 * Usage is recorded as tokens only (`llm_usage` stores quantities, never the input).
 */
@Injectable()
export class HandbookEmbeddingService {
  private client?: OpenAI;

  constructor(
    private readonly config: AppConfigService,
    private readonly usage: LlmUsageService,
  ) {}

  private openai(): OpenAI {
    if (!this.client) {
      const apiKey = this.config.openai.apiKey;
      if (!apiKey) {
        throw new ConfigurationException(
          'OPENAI_API_KEY is not set; the handbook cannot embed key points.',
        );
      }
      this.client = new OpenAI({ apiKey });
    }
    return this.client;
  }

  async embed(
    texts: string[],
    meta: { handbookId: string },
  ): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += HANDBOOK_EMBEDDING_BATCH) {
      const batch = texts.slice(i, i + HANDBOOK_EMBEDDING_BATCH);
      const res = await this.withRetry(() =>
        this.openai().embeddings.create({
          model: HANDBOOK_EMBEDDING_MODEL,
          input: batch,
          dimensions: HANDBOOK_EMBEDDING_DIMENSIONS,
        }),
      );
      for (const item of res.data) {
        out.push(normalise(Float32Array.from(item.embedding)));
      }
      void this.usage.record({
        provider: 'openai',
        model: HANDBOOK_EMBEDDING_MODEL,
        task: LlmTask.HANDBOOK_EMBED,
        promptTokens: res.usage?.prompt_tokens ?? 0,
        totalTokens: res.usage?.total_tokens ?? res.usage?.prompt_tokens ?? 0,
        metadata: { handbookId: meta.handbookId },
      });
    }
    return out;
  }

  private async withRetry<T>(call: () => Promise<T>, attempts = 3): Promise<T> {
    let last: unknown;
    for (let n = 0; n < attempts; n++) {
      try {
        return await call();
      } catch (error) {
        last = error;
        const status = (error as { status?: number })?.status;
        const retryable =
          status === undefined || status === 429 || status >= 500;
        if (!retryable || n === attempts - 1) break;
        await new Promise((r) => setTimeout(r, 500 * 2 ** n));
      }
    }
    throw last;
  }
}
