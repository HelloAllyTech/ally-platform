import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_INTERVIEW_WRITER,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { HubModelsService, pickHubModel } from '../hub-models';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { callCost } from '../prd-document/prd-writer';
import { withDefinitions } from '../decision-rules/definitions.rules';
import { INTERVIEW_WRITER_LIMITS } from './short-interview.rules';

export interface InterviewWriterCall {
  title: string;
  parts: string;
  settled: string;
  sources: string;
  /** What code couldn't keep last time, for the one retry. */
  feedback?: string;
  ideaId: string;
  /** What makes an opportunity good (12-23), from the version the idea keeps. */
  definitions?: string | null;
}

/** The model side of the short interview's writer (12-22). Faked in tests. */
export interface InterviewWriterPort {
  write(
    call: InterviewWriterCall,
  ): Promise<{ text: string; model: string; costUsd: number }>;
}

export const INTERVIEW_WRITER = Symbol('INTERVIEW_WRITER');

/** Asked beside the parts, so the answer keeps its shape whatever the prompt's text says. */
const FIT_ASK =
  'Also add "fit" and "fitWhy" beside "parts": judge the idea against the definitions, from everything the person said, their answers included. A title that names a feature is fine when their words say who it is for and what hurts or is gained. "fit" is "good", "too_big", "too_small" or "not_opportunity"; "fitWhy" is one plain sentence naming what in the idea shows it, or "" when it is good. Say anything but "good" only when the definitions plainly say so: a missing detail is an open question, not a poor fit. When all they ask for is a different word, colour, size or position of something already on the screen, it is "too_small", however good the reason given for it. A problem people run into is not too small because its fix may be: judge what it costs them.';

/** The registry row (`ai-task-registry.constants.ts`). */
export const INTERVIEW_WRITER_TASK_ID = 'product-hub-interview-writer';

/**
 * Renders `product_hub_interview_writer` and makes one JSON call, on the prompt's model in the
 * Skills Store, else Settings › Models' drafter. Recorded in `llm_usage` as
 * `product_hub_interview_writer` with the idea's id.
 */
@Injectable()
export class LlmInterviewWriter implements InterviewWriterPort {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    private readonly privacy: HubPrivacyFence,
    @Optional() private readonly models?: HubModelsService,
  ) {}

  async write({ definitions, ...input }: InterviewWriterCall) {
    // No end user's personal data reaches a model (owner, 12-16).
    const call = await this.privacy.scrubBody(input);
    const code = PRODUCT_HUB_INTERVIEW_WRITER.code;
    const template = (await this.prompts.resolvePrompt(code))?.prompt ?? '';
    if (!template.trim())
      throw new Error('The interview writer prompt is missing.');
    const { model } = await pickHubModel(this.models, {
      taskId: INTERVIEW_WRITER_TASK_ID,
      role: 'drafter',
      promptCode: code,
      backup: false,
    });
    const result = await this.completion.complete({
      taskId: INTERVIEW_WRITER_TASK_ID,
      task: LlmTask.PRODUCT_HUB_INTERVIEW_WRITER,
      promptCode: code,
      model,
      system: withDefinitions(
        definitions ?? null,
        renderPrompt(PRODUCT_HUB_INTERVIEW_WRITER, template, {
          title: call.title,
          parts: call.parts,
          settled: call.settled,
          sources: call.sources,
        }),
      ),
      prompt: `${
        call.feedback
          ? `Write every part again. Last time these could not be kept:\n${call.feedback}\nUse only numbers that are in the sources, and no ids.`
          : 'Write the parts now.'
      }${definitions ? `\n\n${FIT_ASK}` : ''}`,
      maxTokens: INTERVIEW_WRITER_LIMITS.MAX_OUTPUT_TOKENS,
      jsonMode: true,
      timeoutMs: INTERVIEW_WRITER_LIMITS.TIMEOUT_MS,
      usageMetadata: { ideaId: call.ideaId },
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
