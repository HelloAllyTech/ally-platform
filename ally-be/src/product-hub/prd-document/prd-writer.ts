import { Injectable } from '@nestjs/common';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PRODUCT_HUB_PRD_WRITER, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  PRD_WRITER_LIMITS,
  PRD_WRITER_MODEL,
  PRD_WRITER_PROVIDER,
  PRD_WRITER_TASK_ID,
} from './prd-document.constants';

export interface PrdWriterCall {
  sections: string;
  title: string;
  facts: string;
  bet: string;
  /** What code dropped last time, for the one retry. */
  feedback?: string;
  ideaId: string;
}

export interface PrdWriterAnswer {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** The model side of the PRD writer. Faked in tests. */
export interface PrdWriterPort {
  /** The model this pass will use, and what a call at most may cost there. */
  model(): Promise<string>;
  write(call: PrdWriterCall): Promise<PrdWriterAnswer>;
}

export const PRD_WRITER = Symbol('PRD_WRITER');

/** A Gemini model, by its id. */
export const isGeminiModel = (model: string | null | undefined): boolean =>
  /^gemini-/i.test(String(model ?? '').trim());

/** The cost of a call, from the pricing table the usage dashboards bill by. */
export function callCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  return computeCostUsd(model, inputTokens, outputTokens).costUsd;
}

/** The most one call may cost: the input as sent, and the whole output budget. */
export function worstCaseCost(model: string, promptChars: number): number {
  return callCost(
    model,
    Math.ceil(promptChars / 3),
    PRD_WRITER_LIMITS.MAX_OUTPUT_TOKENS,
  );
}

/**
 * Renders `product_hub_prd_writer` and makes one JSON call, on Gemini only: the Skills Store's
 * model for the prompt when it is a Gemini model, otherwise `PRD_WRITER_MODEL`. The model is
 * named on the call, so the completion service never falls back to another provider. Usage is
 * recorded in `llm_usage` as `product_hub_prd_writer` with the idea's id.
 */
@Injectable()
export class GeminiPrdWriter implements PrdWriterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
  ) {}

  async model(): Promise<string> {
    const resolved = await this.prompts
      .resolvePrompt(PRODUCT_HUB_PRD_WRITER.code)
      .catch(() => null);
    return isGeminiModel(resolved?.model) &&
      (!resolved?.provider || resolved.provider === PRD_WRITER_PROVIDER)
      ? resolved!.model!
      : PRD_WRITER_MODEL;
  }

  async write(call: PrdWriterCall): Promise<PrdWriterAnswer> {
    const resolved = await this.prompts.resolvePrompt(
      PRODUCT_HUB_PRD_WRITER.code,
    );
    const template = resolved?.prompt ?? '';
    if (!template.trim()) throw new Error('The PRD writer prompt is missing.');
    const model = await this.model();
    const system = renderPrompt(PRODUCT_HUB_PRD_WRITER, template, {
      sections: call.sections,
      title: call.title,
      facts: call.facts,
      bet: call.bet,
    });
    const result = await this.completion.complete({
      taskId: PRD_WRITER_TASK_ID,
      task: LlmTask.PRODUCT_HUB_PRD_WRITER,
      promptCode: PRODUCT_HUB_PRD_WRITER.code,
      model,
      provider: PRD_WRITER_PROVIDER,
      system,
      prompt: call.feedback
        ? `Write the sections again. Last time these could not be kept:\n${call.feedback}\nFix them: use only numbers that are in the facts, no ids, whole sentences.`
        : 'Write the sections now.',
      maxTokens: PRD_WRITER_LIMITS.MAX_OUTPUT_TOKENS,
      jsonMode: true,
      timeoutMs: PRD_WRITER_LIMITS.TIMEOUT_MS,
      usageMetadata: { ideaId: call.ideaId },
    });
    const inputTokens = result.usage?.inputTokens ?? 0;
    const outputTokens = result.usage?.outputTokens ?? 0;
    return {
      text: result.text,
      model: result.model,
      inputTokens,
      outputTokens,
      costUsd: callCost(result.model, inputTokens, outputTokens),
    };
  }
}
