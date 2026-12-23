import { Injectable, Optional } from '@nestjs/common';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import { withDefinitions } from '../decision-rules/definitions.rules';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import {
  PRODUCT_HUB_COMPOSER_INTENT,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  BASE_COMPOSER_LABELS,
  CLASSIFIER_BACKUP_MODEL,
  CLASSIFIER_MODEL,
  FRONT_DOOR_LIMITS,
  PRODUCT_HUB_COMPOSER_INTENT_TASK_ID,
  type ClassifierKind,
  type ComposerLabel,
} from './front-door.constants';
import { readClassifier } from './front-door.rules';
import { HubModelsService, pickHubModel } from '../hub-models';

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
  /**
   * `labels` is the set the model may answer with (chunk 10l: `broken` joins only while the Hub's
   * bug setting is on). Left out, chunk 10c's three.
   */
  classify(
    kind: ClassifierKind,
    input: string,
    options?: { labels?: readonly ComposerLabel[] },
  ): Promise<Classification>;
}

/** The answer format's label list as the prompt's `{{labels}}` shows it: `"idea" | "question"`. */
export const labelsForPrompt = (labels: readonly ComposerLabel[]): string =>
  labels.map((l) => `"${l}"`).join(' | ');

export const HUB_CLASSIFIER = Symbol('HUB_CLASSIFIER');

/** Today's implementation: gpt-4o-mini in JSON mode, a fixed label set, the backup on failure. */
@Injectable()
export class LlmHubClassifier implements HubClassifier {
  constructor(
    private readonly prompts: PromptSharedService,
    private readonly completion: LlmCompletionService,
    /** 12-16: no end user's personal data reaches the model (absent in older specs: emails and phones only). */
    @Optional() private readonly privacy?: HubPrivacyFence,
    /** 12-17: Settings › Models (absent in older specs: today's models). */
    @Optional() private readonly models?: HubModelsService,
    /** 12-23: what the Hub's words mean (absent in older specs: the prompt alone). */
    @Optional() private readonly definitions?: HubDefinitionsService,
  ) {}

  async classify(
    kind: ClassifierKind,
    input: string,
    options: { labels?: readonly ComposerLabel[] } = {},
  ): Promise<Classification> {
    const labels = options.labels ?? BASE_COMPOSER_LABELS;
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
    const definitions = await this.definitions?.current('words');
    const rendered = renderPrompt(PRODUCT_HUB_COMPOSER_INTENT, template, {
      words: (this.privacy
        ? (await this.privacy.ready(), this.privacy.scrub(input))
        : fenceScrub(input)
      ).slice(0, FRONT_DOOR_LIMITS.CLASSIFY_INPUT_CHARS),
      labels: labelsForPrompt(labels),
    });
    const system = withDefinitions(definitions?.text ?? null, rendered);
    let lastError: string | null = null;
    // 12-17: the prompt's model, else Settings › Models' drafter; then the backup.
    const pick = this.models
      ? await pickHubModel(this.models, {
          taskId: PRODUCT_HUB_COMPOSER_INTENT_TASK_ID,
          role: 'drafter',
          promptCode: PRODUCT_HUB_COMPOSER_INTENT.code,
        })
      : { model: CLASSIFIER_MODEL, backup: CLASSIFIER_BACKUP_MODEL };
    for (const model of [pick.model, pick.backup].filter(
      (m): m is string => !!m,
    )) {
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
          usageMetadata: { definitions: definitions?.version ?? null },
        });
        const reading = readClassifier(result.text, labels);
        // Chunk 10q: a reply with no readable label (cut short, or not JSON) is a failed call, not
        // a "question": the backup model gets the message before code takes the safe side.
        if (reading.modelLabel === null || reading.confidence === null) {
          lastError = `unreadable reply (${result.stopReason ?? 'stop'}) from ${result.model}`;
          continue;
        }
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
