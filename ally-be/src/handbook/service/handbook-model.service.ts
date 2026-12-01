import { Injectable } from '@nestjs/common';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { HandbookErrorCode } from '../enum/handbook.enum';
import { parseJsonObject } from '../util/chapter.util';

export interface HandbookModelCall {
  taskId: string;
  task: LlmTask;
  system: string;
  prompt: string;
  maxTokens: number;
  handbookId: string;
  runId: string;
}

export interface HandbookModelResult<T> {
  value: T | null;
  /** USD from the shared pricing table (`computeCostUsd`) for every attempt, used or not. */
  costUsd: number;
  calls: number;
  /** Set when value is null: why, as a fixed code. */
  errorCode: HandbookErrorCode | null;
}

/**
 * Every handbook generation call goes through here: `LlmCompletionService.complete` (provider-
 * agnostic, fallback, a token-only `llm_usage` row), JSON parsing, one retry, and the cost of each
 * attempt priced with the shared table so the run's spending limit is exact.
 *
 * Confidentiality: neither the prompt nor the reply is logged or stored here, and a thrown error's
 * message is never read (it could echo text). `usageMetadata` carries ids only.
 */
@Injectable()
export class HandbookModelService {
  constructor(private readonly llm: LlmCompletionService) {}

  async json<T>(
    call: HandbookModelCall,
    parse: (raw: Record<string, unknown>) => T | null,
    attempts = 2,
  ): Promise<HandbookModelResult<T>> {
    let costUsd = 0;
    let calls = 0;
    let errorCode: HandbookErrorCode | null = null;
    for (let n = 0; n < attempts; n++) {
      try {
        calls += 1;
        const res = await this.llm.complete({
          taskId: call.taskId,
          task: call.task,
          system: call.system,
          prompt: call.prompt,
          maxTokens: call.maxTokens,
          jsonMode: true,
          usageMetadata: { handbookId: call.handbookId, runId: call.runId },
        });
        costUsd += computeCostUsd(
          res.model,
          res.usage.inputTokens,
          res.usage.outputTokens,
        ).costUsd;
        if (res.stopReason === 'max_tokens') {
          errorCode = HandbookErrorCode.MODEL_OUTPUT_UNUSABLE;
          continue;
        }
        const obj = parseJsonObject(res.text);
        const value = obj ? parse(obj) : null;
        if (value !== null) return { value, costUsd, calls, errorCode: null };
        errorCode = HandbookErrorCode.MODEL_OUTPUT_UNUSABLE;
      } catch {
        // Message deliberately unread: provider errors can quote the prompt.
        errorCode = HandbookErrorCode.PROCESSING_FAILED;
      }
    }
    return { value: null, costUsd, calls, errorCode };
  }
}
