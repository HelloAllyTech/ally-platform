import { Injectable } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_COMPOSER_INTENT,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  CLASSIFIER_BACKUP_MODEL,
  CLASSIFIER_MODEL,
  FRONT_DOOR_LIMITS,
  PRODUCT_HUB_COMPOSER_INTENT_TASK_ID,
  type ClassifierKind,
  type ComposerLabel,
} from './front-door.constants';
import { readClassifier } from './front-door.rules';

export interface Classification {
  label: ComposerLabel;
  /** What the model said before code's threshold (null when none answered). */
  modelLabel: ComposerLabel | null;
  confidence: number | null;
  /** The model that answered, or null when none did. */
  model: string | null;
  error: string | null;
}

/**
 * The Hub classifier (PRD §10.2): one interface, `classify(kind, input) → { label, confidence }`.
 * Today a small LLM answers it; a system decision model can replace it behind the same interface,
 * tested on the decisions logged in `product_hub_classifier_decisions`. Never decides a rule: it
 * only reads a message, and code takes the safe side below the bar.
 */
export interface HubClassifier {
  classify(kind: ClassifierKind, input: string): Promise<Classification>;
}

export const HUB_CLASSIFIER = Symbol('HUB_CLASSIFIER');

/** Today's implementation: gpt-4o-mini in JSON mode, a fixed label set, the backup on failure. */
@Injectable()
export class LlmHubClassifier implements HubClassifier {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
  ) {}

  async classify(kind: ClassifierKind, input: string): Promise<Classification> {
    if (kind !== 'composer_intent') {
      return {
        label: 'question',
        modelLabel: null,
        confidence: null,
        model: null,
        error: `unknown kind ${kind}`,
      };
    }
    const template =
      (await this.prompts.getPromptByCode(PRODUCT_HUB_COMPOSER_INTENT.code)) ??
      '';
    const system = renderPrompt(PRODUCT_HUB_COMPOSER_INTENT, template, {
      words: input.slice(0, FRONT_DOOR_LIMITS.CLASSIFY_INPUT_CHARS),
    });
    let lastError: string | null = null;
    for (const model of [CLASSIFIER_MODEL, CLASSIFIER_BACKUP_MODEL]) {
      try {
        const result = await this.completion.complete({
          taskId: PRODUCT_HUB_COMPOSER_INTENT_TASK_ID,
          task: LlmTask.PRODUCT_HUB_COMPOSER_INTENT,
          promptCode: PRODUCT_HUB_COMPOSER_INTENT.code,
          model,
          system,
          prompt: 'Label the message now.',
          maxTokens: FRONT_DOOR_LIMITS.CLASSIFY_MAX_TOKENS,
          jsonMode: true,
          timeoutMs: FRONT_DOOR_LIMITS.CLASSIFY_TIMEOUT_MS,
        });
        const reading = readClassifier(result.text);
        return { ...reading, model: result.model, error: null };
      } catch (e) {
        lastError = (e as Error)?.message?.slice(0, 200) ?? 'failed';
      }
    }
    return {
      label: 'question',
      modelLabel: null,
      confidence: null,
      model: null,
      error: lastError,
    };
  }
}
