import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_UNDERSTAND_CAPTURE,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import {
  CAPTURE_LIMITS,
  PRODUCT_HUB_UNDERSTAND_TASK_ID,
} from './capture.constants';
import type { TypeOption } from './capture.rules';

export interface UnderstandResult {
  /** The model's raw JSON text; code checks it (`checkUnderstanding`). */
  text: string;
  model: string;
}

/** The model side of capture. Faked in tests; it only suggests. */
export interface CaptureUnderstanderPort {
  understand(input: {
    words: string;
    types: TypeOption[];
    areas: string[];
    ideaId: string;
  }): Promise<UnderstandResult>;
}

export const CAPTURE_UNDERSTANDER = Symbol('CAPTURE_UNDERSTANDER');

/** Renders `product_hub_understand_capture` and makes the one cheap call (registry row). */
@Injectable()
export class CaptureUnderstander implements CaptureUnderstanderPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    /** 12-17: Settings › Models (absent in older specs: today's model). */
    @Optional() private readonly models?: HubModelsService,
  ) {}

  async understand(input: {
    words: string;
    types: TypeOption[];
    areas: string[];
    ideaId: string;
  }): Promise<UnderstandResult> {
    const template =
      (await this.prompts.getPromptByCode(
        PRODUCT_HUB_UNDERSTAND_CAPTURE.code,
      )) ?? '';
    const system = renderPrompt(PRODUCT_HUB_UNDERSTAND_CAPTURE, template, {
      words: input.words.slice(0, CAPTURE_LIMITS.UNDERSTAND_INPUT_CHARS),
      types: input.types.map((t) => `- ${t.key}: ${t.name}`).join('\n'),
      areas: input.areas.length
        ? input.areas.map((a) => `- ${a}`).join('\n')
        : '(none yet)',
    });
    const { model } = await pickHubModel(this.models, {
      taskId: PRODUCT_HUB_UNDERSTAND_TASK_ID,
      role: 'drafter',
      promptCode: PRODUCT_HUB_UNDERSTAND_CAPTURE.code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: PRODUCT_HUB_UNDERSTAND_TASK_ID,
      task: LlmTask.PRODUCT_HUB_UNDERSTAND_CAPTURE,
      promptCode: PRODUCT_HUB_UNDERSTAND_CAPTURE.code,
      // 12-17: the prompt's model, else Settings › Models' drafter, else today's.
      model,
      system,
      prompt: 'Say what you understood now.',
      maxTokens: CAPTURE_LIMITS.UNDERSTAND_MAX_TOKENS,
      // 12-14: thinking ate the cap and the answer stopped at "Here is the JSON requested:".
      thinkingLevel: 'low',
      jsonMode: true,
      timeoutMs: CAPTURE_LIMITS.UNDERSTAND_TIMEOUT_MS,
      usageMetadata: { ideaId: input.ideaId },
    });
    return { text: result.text, model: result.model };
  }
}
