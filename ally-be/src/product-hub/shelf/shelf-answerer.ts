import { Injectable } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PRODUCT_HUB_SHELF_ANSWER, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';

export const SHELF_ANSWER_TASK_ID = 'product-hub-shelf-answer';

export const SHELF_ANSWER_LIMITS = {
  PROPOSAL_MAX: 40_000,
  REPLY_MAX: 4000,
  MAX_OUTPUT_TOKENS: 2000,
  TIMEOUT_MS: 45_000,
} as const;

export interface ShelfAnswererPort {
  /** The answer, or null when none came back. */
  answer(input: {
    draftId: string;
    proposal: string;
    earlier: string;
    question: string;
  }): Promise<string | null>;
}

export const SHELF_ANSWERER = Symbol('SHELF_ANSWERER');

/** One call: the product owner's question, answered from the proposal and its sources alone. */
@Injectable()
export class LlmShelfAnswerer implements ShelfAnswererPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    private readonly models: HubModelsService,
  ) {}

  async answer(input: {
    draftId: string;
    proposal: string;
    earlier: string;
    question: string;
  }): Promise<string | null> {
    const template =
      (await this.prompts.getPromptByCode(PRODUCT_HUB_SHELF_ANSWER.code)) ?? '';
    if (!template.trim()) return null;
    const { model } = await pickHubModel(this.models, {
      taskId: SHELF_ANSWER_TASK_ID,
      role: 'drafter',
      promptCode: PRODUCT_HUB_SHELF_ANSWER.code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: SHELF_ANSWER_TASK_ID,
      task: LlmTask.PRODUCT_HUB_SHELF_ANSWER,
      promptCode: PRODUCT_HUB_SHELF_ANSWER.code,
      model,
      system: renderPrompt(PRODUCT_HUB_SHELF_ANSWER, template, {
        proposal: input.proposal.slice(0, SHELF_ANSWER_LIMITS.PROPOSAL_MAX),
        earlier: input.earlier || 'None.',
        question: input.question,
      }),
      prompt: 'Answer the question now.',
      maxTokens: SHELF_ANSWER_LIMITS.MAX_OUTPUT_TOKENS,
      timeoutMs: SHELF_ANSWER_LIMITS.TIMEOUT_MS,
      usageMetadata: { draftId: input.draftId },
    });
    return result.text.trim().slice(0, SHELF_ANSWER_LIMITS.REPLY_MAX) || null;
  }
}
