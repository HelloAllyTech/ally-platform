import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_OPPORTUNITY_CHAT,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { isGeminiModel } from '../prd-document/prd-writer';
import { HubModelsService, pickHubModel } from '../hub-models';
import {
  OPPORTUNITY_CHAT_LIMITS,
  OPPORTUNITY_CHAT_MODEL,
  OPPORTUNITY_CHAT_TASK_ID,
  readSuggestion,
  sectionsBlock,
  type ChatSection,
  type ChatSuggestion,
} from './opportunity-chat.rules';

export interface ChatSuggesterPort {
  suggest(input: {
    ideaId: string;
    title: string;
    sections: ChatSection[];
    message: string;
  }): Promise<ChatSuggestion | null>;
}

export const CHAT_SUGGESTER = Symbol('CHAT_SUGGESTER');

/** One JSON call: does this message change a PRD section, and to what. */
@Injectable()
export class GeminiChatSuggester implements ChatSuggesterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    /** 12-17: Settings › Models (absent in older specs: the prompt's Gemini model, else today's). */
    @Optional() private readonly models?: HubModelsService,
  ) {}

  async suggest(input: {
    ideaId: string;
    title: string;
    sections: ChatSection[];
    message: string;
  }): Promise<ChatSuggestion | null> {
    const resolved = await this.prompts.resolvePrompt(
      PRODUCT_HUB_OPPORTUNITY_CHAT.code,
    );
    const template = resolved?.prompt ?? '';
    if (!template.trim()) return null;
    // 12-17: the prompt's model, else Settings › Models' drafter, else the chat's own default.
    const model = this.models
      ? (
          await pickHubModel(this.models, {
            taskId: OPPORTUNITY_CHAT_TASK_ID,
            role: 'drafter',
            promptCode: PRODUCT_HUB_OPPORTUNITY_CHAT.code,
            codeDefault: OPPORTUNITY_CHAT_MODEL,
            backup: false,
          })
        ).model
      : isGeminiModel(resolved?.model)
        ? resolved!.model!
        : OPPORTUNITY_CHAT_MODEL;
    const result = await this.completion.complete({
      taskId: OPPORTUNITY_CHAT_TASK_ID,
      task: LlmTask.PRODUCT_HUB_OPPORTUNITY_CHAT,
      promptCode: PRODUCT_HUB_OPPORTUNITY_CHAT.code,
      model,
      system: renderPrompt(PRODUCT_HUB_OPPORTUNITY_CHAT, template, {
        title: input.title,
        sections: sectionsBlock(input.sections),
        message: input.message,
      }),
      prompt: 'Decide now, and answer in JSON.',
      maxTokens: OPPORTUNITY_CHAT_LIMITS.MAX_OUTPUT_TOKENS,
      jsonMode: true,
      timeoutMs: OPPORTUNITY_CHAT_LIMITS.TIMEOUT_MS,
      usageMetadata: { ideaId: input.ideaId },
    });
    return readSuggestion(result.text, input.sections);
  }
}
