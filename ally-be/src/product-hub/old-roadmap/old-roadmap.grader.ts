import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { withDefinitions } from '../decision-rules/definitions.rules';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PRODUCT_HUB_ASSESS_ITEM, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  OLD_ROADMAP_LIMITS,
  PRODUCT_HUB_ASSESS_TASK_ID,
} from './old-roadmap.constants';
import type { ItemSource, PieceDef } from './old-roadmap.rules';

export interface GradeCall {
  /** The rendered system prompt, so the caller can reserve its worst-case cost first. */
  system: string;
  opportunityId: string;
  runId: string;
}

export interface GradeResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

/** The model side of the dry run. Faked in tests; never decides a verdict. */
export interface OldRoadmapGraderPort {
  model(): Promise<string>;
  render(pieces: PieceDef[], sources: ItemSource[]): Promise<string>;
  grade(call: GradeCall): Promise<GradeResult>;
}

/** Renders `product_hub_assess_item` and makes one cheap call per item (registry row above). */
@Injectable()
export class OldRoadmapGrader implements OldRoadmapGraderPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    private readonly resolver: LlmTargetResolverService,
    /** 12-17: Settings › Models (absent in older specs: today's model). */
    @Optional() private readonly models?: HubModelsService,
    /** 12-23: what the Hub's words mean (absent in older specs: the prompt alone). */
    @Optional() private readonly definitions?: HubDefinitionsService,
  ) {}

  /** 12-17: the prompt's model, else Settings › Models' drafter, else today's. */
  async model(): Promise<string> {
    const { model } = await pickHubModel(this.models, {
      taskId: PRODUCT_HUB_ASSESS_TASK_ID,
      role: 'drafter',
      promptCode: PRODUCT_HUB_ASSESS_ITEM.code,
      backup: false,
    });
    return model;
  }

  async render(pieces: PieceDef[], sources: ItemSource[]): Promise<string> {
    const template =
      (await this.prompts.getPromptByCode(PRODUCT_HUB_ASSESS_ITEM.code)) ?? '';
    const definitions = await this.definitions?.current('opportunity');
    return withDefinitions(
      definitions?.text ?? null,
      renderPrompt(PRODUCT_HUB_ASSESS_ITEM, template, {
        criteria: renderCriteria(pieces),
        sources: renderSources(sources),
      }),
    );
  }

  async grade(call: GradeCall): Promise<GradeResult> {
    const result = await this.completion.complete({
      taskId: PRODUCT_HUB_ASSESS_TASK_ID,
      task: LlmTask.PRODUCT_HUB_ASSESS_ITEM,
      promptCode: PRODUCT_HUB_ASSESS_ITEM.code,
      model: await this.model(),
      system: call.system,
      prompt: 'Grade every criterion now.',
      maxTokens: OLD_ROADMAP_LIMITS.MAX_OUTPUT_TOKENS,
      jsonMode: true,
      timeoutMs: 90_000,
      usageMetadata: { runId: call.runId, opportunityId: call.opportunityId },
    });
    return {
      text: result.text,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cachedTokens: result.usage.cachedTokens ?? 0,
    };
  }
}

export function renderCriteria(pieces: PieceDef[]): string {
  return pieces
    .flatMap((p) =>
      p.criteria.map(
        (c) =>
          `- ${p.key}.${c.key}: ${c.label}. ${c.check.replace(/\s+/g, ' ')}`,
      ),
    )
    .join('\n');
}

export function renderSources(sources: ItemSource[]): string {
  return sources
    .map(
      (s) =>
        `- ${s.id} [${s.pieces.length ? s.pieces.join(', ') : 'any'}] ${s.label}:\n${s.text}`,
    )
    .join('\n\n');
}
