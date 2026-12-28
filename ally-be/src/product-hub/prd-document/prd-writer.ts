import { Injectable, Optional } from '@nestjs/common';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_PRD_BUILD_PLAN,
  PRODUCT_HUB_PRD_WRITER,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  PRD_BUILD_PLAN_LIMITS,
  PRD_BUILD_PLAN_TASK_ID,
  PRD_WRITER_LIMITS,
  PRD_WRITER_MODEL,
  PRD_WRITER_TASK_ID,
} from './prd-document.constants';
import { HubModelsService, pickHubModel } from '../hub-models';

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

/** 12-15: what the build planner reads: the PRD written so far and the same facts. */
export interface PrdBuildPlanCall {
  title: string;
  prd: string;
  facts: string;
  ideaId: string;
}

/** The model side of the PRD writer. Faked in tests. */
export interface PrdWriterPort {
  /** The model this pass will use, and what a call at most may cost there. */
  model(): Promise<string>;
  write(call: PrdWriterCall): Promise<PrdWriterAnswer>;
  /** 12-15: drafts the build half (absent in older fakes: no build half is drafted). */
  plan?(call: PrdBuildPlanCall): Promise<PrdWriterAnswer>;
}

export const PRD_WRITER = Symbol('PRD_WRITER');

/** Sent with every write (code checks each: prd-evidence.rules). */
const WRITE_HONESTLY =
  'Evidence comes only from facts with a source outside the people asking: a usage figure, an interview, a bug report, a Roadmap item, a linked idea or a web page. What a person said is their claim, not evidence: never write that research or data shows it. Never name a file, a folder of code or a pull request: say in plain words what the product does.';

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
 * Renders `product_hub_prd_writer` and makes one JSON call. 12-17: on the prompt's model in the
 * Skills Store, else Settings › Models' drafter, else `PRD_WRITER_MODEL` (the writer ran on it
 * before Settings › Models existed). The model is named on the call, so the completion service
 * never falls back to another one. Usage is recorded in `llm_usage` as `product_hub_prd_writer`
 * with the idea's id.
 */
@Injectable()
export class GeminiPrdWriter implements PrdWriterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    /** 12-17: Settings › Models (absent in older specs: the prompt's Gemini model, else today's). */
    @Optional() private readonly models?: HubModelsService,
  ) {}

  async model(): Promise<string> {
    return this.modelFor(PRD_WRITER_TASK_ID, PRODUCT_HUB_PRD_WRITER.code);
  }

  private async modelFor(taskId: string, promptCode: string): Promise<string> {
    if (!this.models) {
      const resolved = await this.prompts
        .resolvePrompt(promptCode)
        .catch(() => null);
      return isGeminiModel(resolved?.model)
        ? resolved!.model!
        : PRD_WRITER_MODEL;
    }
    const { model } = await pickHubModel(this.models, {
      taskId,
      role: 'drafter',
      promptCode,
      codeDefault: PRD_WRITER_MODEL,
      backup: false,
    });
    return model;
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
      system,
      prompt: call.feedback
        ? `Write the sections again. Last time these could not be kept:\n${call.feedback}\nFix them: use only numbers that are in the facts, no ids, whole sentences. ${WRITE_HONESTLY}`
        : `Write the sections now. ${WRITE_HONESTLY}`,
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

  /**
   * 12-15: renders `product_hub_prd_build_plan` and makes one JSON call on its prompt's model,
   * else the writer's, recorded in `llm_usage` as `product_hub_prd_build_plan` with the idea's id.
   */
  async plan(call: PrdBuildPlanCall): Promise<PrdWriterAnswer> {
    const resolved = await this.prompts.resolvePrompt(
      PRODUCT_HUB_PRD_BUILD_PLAN.code,
    );
    const template = resolved?.prompt ?? '';
    if (!template.trim())
      throw new Error('The PRD build plan prompt is missing.');
    const model = await this.modelFor(
      PRD_BUILD_PLAN_TASK_ID,
      PRODUCT_HUB_PRD_BUILD_PLAN.code,
    );
    const system = renderPrompt(PRODUCT_HUB_PRD_BUILD_PLAN, template, {
      title: call.title,
      prd: call.prd,
      facts: call.facts,
    });
    const result = await this.completion.complete({
      taskId: PRD_BUILD_PLAN_TASK_ID,
      task: LlmTask.PRODUCT_HUB_PRD_BUILD_PLAN,
      promptCode: PRODUCT_HUB_PRD_BUILD_PLAN.code,
      model,
      system,
      prompt: 'Draft the build half now.',
      maxTokens: PRD_BUILD_PLAN_LIMITS.MAX_OUTPUT_TOKENS,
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
