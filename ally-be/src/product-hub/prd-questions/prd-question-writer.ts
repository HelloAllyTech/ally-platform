import { Injectable } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_OWNER_QUESTIONS,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';

export const PRD_QUESTIONS_TASK_ID = 'product-hub-owner-questions';

const MAX_OUTPUT_TOKENS = 8000;
const TIMEOUT_MS = 90_000;

export interface PrdQuestionWriterPort {
  /** The model's JSON, as it came; null when there is no prompt to run. */
  write(input: {
    howMany: number;
    work: string;
    metrics: string;
    earlier: string;
  }): Promise<string | null>;
}

export const PRD_QUESTION_WRITER = Symbol('PRD_QUESTION_WRITER');

/** One JSON call: what to ask the product owner next. */
@Injectable()
export class LlmPrdQuestionWriter implements PrdQuestionWriterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    private readonly models: HubModelsService,
  ) {}

  async write(input: {
    howMany: number;
    work: string;
    metrics: string;
    earlier: string;
  }): Promise<string | null> {
    const code = PRODUCT_HUB_OWNER_QUESTIONS.code;
    const template = (await this.prompts.getPromptByCode(code)) ?? '';
    if (!template.trim()) return null;
    const { model } = await pickHubModel(this.models, {
      taskId: PRD_QUESTIONS_TASK_ID,
      role: 'drafter',
      promptCode: code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: PRD_QUESTIONS_TASK_ID,
      task: LlmTask.PRODUCT_HUB_OWNER_QUESTIONS,
      promptCode: code,
      model,
      system: renderPrompt(PRODUCT_HUB_OWNER_QUESTIONS, template, {
        how_many: String(input.howMany),
        work: input.work,
        metrics: input.metrics,
        earlier: input.earlier,
      }),
      prompt: 'Write the questions now, in JSON.',
      maxTokens: MAX_OUTPUT_TOKENS,
      jsonMode: true,
      timeoutMs: TIMEOUT_MS,
    });
    return result.text;
  }
}
