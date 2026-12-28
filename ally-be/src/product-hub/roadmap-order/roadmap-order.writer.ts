import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PRODUCT_HUB_ROADMAP_ORDER, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import { callCost } from '../prd-document/prd-writer';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { ROADMAP_ORDER } from './roadmap-order.rules';

export interface RoadmapOrderCall {
  items: string;
  goals: string;
  today: string;
  /** What code couldn't keep last time, for the one retry. */
  feedback?: string;
}

/** The model side of the Roadmap's order. Faked in tests. */
export interface RoadmapOrderWriterPort {
  order(
    call: RoadmapOrderCall,
  ): Promise<{ text: string; model: string; costUsd: number }>;
}

export const ROADMAP_ORDER_WRITER = Symbol('ROADMAP_ORDER_WRITER');

/** The registry row (`ai-task-registry.constants.ts`). */
export const ROADMAP_ORDER_TASK_ID = 'product-hub-roadmap-order';

/**
 * Renders `product_hub_roadmap_order` and makes one JSON call on the prompt's model in the Skills
 * Store, else Settings › Models' drafter. Recorded in `llm_usage` as `product_hub_roadmap_order`.
 */
@Injectable()
export class LlmRoadmapOrderWriter implements RoadmapOrderWriterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    private readonly privacy: HubPrivacyFence,
    @Optional() private readonly models?: HubModelsService,
  ) {}

  async order(input: RoadmapOrderCall) {
    // No end user's personal data reaches a model (owner, 12-16).
    const call = await this.privacy.scrubBody(input);
    const code = PRODUCT_HUB_ROADMAP_ORDER.code;
    const template = (await this.prompts.resolvePrompt(code))?.prompt ?? '';
    if (!template.trim())
      throw new Error('The Roadmap order prompt is missing.');
    const { model } = await pickHubModel(this.models, {
      taskId: ROADMAP_ORDER_TASK_ID,
      role: 'drafter',
      promptCode: code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: ROADMAP_ORDER_TASK_ID,
      task: LlmTask.PRODUCT_HUB_ROADMAP_ORDER,
      promptCode: code,
      model,
      system: renderPrompt(PRODUCT_HUB_ROADMAP_ORDER, template, {
        items: call.items,
        goals: call.goals,
        today: call.today,
      }),
      prompt: call.feedback
        ? `Order all of them again. Last time the answer could not be kept: ${call.feedback}`
        : 'Order them now.',
      maxTokens: ROADMAP_ORDER.MAX_OUTPUT_TOKENS,
      jsonMode: true,
      thinkingLevel: 'low',
      timeoutMs: ROADMAP_ORDER.TIMEOUT_MS,
    });
    return {
      text: result.text,
      model: result.model,
      costUsd: callCost(
        result.model,
        result.usage?.inputTokens ?? 0,
        result.usage?.outputTokens ?? 0,
      ),
    };
  }
}
