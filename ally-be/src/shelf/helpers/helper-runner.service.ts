import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { LoggerService } from '../../logger/logger.service';
import {
  HELPER_TONE,
  HELPER_TRANSLATE,
  renderPrompt,
} from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import type { RecipeHelper } from '../../llm/router/recipe/recipe.types';
import { HELPER_JOBS } from '../../llm/router/recipe/recipe.types';
import { helpersEnabled } from '../shelf-switch';
import { keepsFacts } from './helper-guards';
import { HELPER_DEFINITIONS } from './helper-definitions';

/** What one helper did to a reply, for the log and the test pane. Never the text. */
export interface HelperRun {
  helper: RecipeHelper;
  outcome: 'changed' | 'unchanged' | 'skipped' | 'kept_draft';
  /** Why the reply kept its earlier text: the code check, a failure or the time budget. */
  reason?: 'guard' | 'failed' | 'timeout' | 'same_language';
  ms: number;
}

export interface AfterDraftInput {
  chatbotId: string;
  /** The helpers on the bot (the recipe's), in any order: they run in the fixed one. */
  helpers: readonly RecipeHelper[];
  /** The model-written reply, final, before code adds its own lines. */
  reply: string;
  /** The person's language (`replyLanguageOf`): en, hi, hi-latn, or a code the bot speaks. */
  language: string;
  /** The reply's own language, as the same detector reads it. */
  replyLanguage: string;
  /** The bot's tone setting (warm, friendly, professional, formal). */
  tone?: string | null;
  /** Names and list values that must come through exactly (the bot's name first). */
  names: readonly string[];
}

/** How each language is named to the translator. */
const LANGUAGE_WORDS: Record<string, string> = {
  en: 'English',
  hi: 'Hindi, in Devanagari script',
  'hi-latn': 'Hinglish (Hindi written in English letters)',
  mr: 'Marathi, in Devanagari script',
  ta: 'Tamil, in Tamil script',
  kn: 'Kannada, in Kannada script',
  bn: 'Bengali, in Bengali script',
};

const TONE_WORDS: Record<string, string> = {
  warm: 'warm and kind',
  friendly: 'friendly and simple',
  professional: 'clear and professional',
  formal: 'formal and polite',
};

/**
 * MESH5 §2c: the translator and the tone polisher, after the draft and before the output screen.
 * The engine calls this only for a reply a model wrote: never on a crisis turn, a hand-over, a
 * session's own lines or any fixed text (exact answers, consent and safety texts). Each helper has
 * its own time budget; past it, or on a failure or a failed code check, the reply goes on without
 * that helper's change. No helper sends, writes or calls anything but its own model.
 */
@Injectable()
export class HelperRunnerService {
  private readonly logger = LoggerService.getInstance(HelperRunnerService.name);

  constructor(
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
  ) {}

  /** Whether a bot's streamed draft must be held: its reply may still be rewritten (decision 3). */
  holdsDraft(helpers: readonly RecipeHelper[] | undefined): boolean {
    return (
      helpersEnabled() &&
      Boolean(helpers?.some((h) => h === 'translate' || h === 'tone'))
    );
  }

  async afterDraft(
    input: AfterDraftInput,
  ): Promise<{ reply: string; runs: HelperRun[] }> {
    const runs: HelperRun[] = [];
    let reply = input.reply;
    if (!helpersEnabled() || !reply.trim()) return { reply, runs };
    for (const helper of ['translate', 'tone'] as const) {
      if (!input.helpers.includes(helper)) continue;
      const started = Date.now();
      if (
        helper === 'translate' &&
        (input.language === input.replyLanguage ||
          !LANGUAGE_WORDS[input.language])
      ) {
        runs.push({
          helper,
          outcome: 'skipped',
          reason: 'same_language',
          ms: 0,
        });
        continue;
      }
      const result = await this.withBudget(
        this.call(helper, reply, input),
        HELPER_DEFINITIONS[helper].budgetMs,
      );
      const ms = Date.now() - started;
      if (result === 'timeout' || result === 'failed') {
        runs.push({ helper, outcome: 'kept_draft', reason: result, ms });
        this.logger.warn(
          `Chatbot ${input.chatbotId}: helper ${helper} ${result}; the reply goes without it`,
        );
        continue;
      }
      const guard = keepsFacts(reply, result, input.names);
      if (!guard.ok) {
        runs.push({ helper, outcome: 'kept_draft', reason: 'guard', ms });
        // Counts only: the tokens themselves may be personal.
        this.logger.warn(
          `Chatbot ${input.chatbotId}: helper ${helper} changed ${guard.missing.length} and added ${guard.added.length} protected values; the reply goes without it`,
        );
        continue;
      }
      runs.push({
        helper,
        outcome: result === reply ? 'unchanged' : 'changed',
        ms,
      });
      reply = result;
    }
    return { reply, runs };
  }

  private async withBudget<T>(
    work: Promise<T>,
    ms: number,
  ): Promise<T | 'timeout'> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), ms);
      timer.unref?.();
    });
    try {
      return await Promise.race([work, late]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async call(
    helper: 'translate' | 'tone',
    reply: string,
    input: AfterDraftInput,
  ): Promise<string | 'failed'> {
    if (!this.prompts || !this.llm) return 'failed';
    const contract = helper === 'translate' ? HELPER_TRANSLATE : HELPER_TONE;
    try {
      const template = await this.prompts.getPromptByCode(contract.code);
      if (!template) return 'failed';
      const names = input.names.filter((n) => n.trim()).join(', ') || '(none)';
      const system =
        helper === 'translate'
          ? renderPrompt(HELPER_TRANSLATE, template, {
              reply,
              language: LANGUAGE_WORDS[input.language],
              names,
            })
          : renderPrompt(HELPER_TONE, template, {
              reply,
              tone: TONE_WORDS[input.tone ?? ''] ?? TONE_WORDS.warm,
              names,
            });
      const result = await this.llm.complete({
        taskId: HELPER_JOBS[helper],
        task:
          helper === 'translate'
            ? LlmTask.HELPER_TRANSLATE
            : LlmTask.HELPER_TONE,
        promptCode: contract.code,
        system,
        prompt: 'Rewrite the reply now.',
        maxTokens: 900,
        temperature: 0,
        jsonMode: true,
        timeoutMs: HELPER_DEFINITIONS[helper].budgetMs,
        usageMetadata: { chatbotId: input.chatbotId, helper },
      });
      if (result.stopReason === 'max_tokens' || result.stopReason === 'refusal')
        return 'failed';
      const parsed = JSON.parse(result.text) as { reply?: unknown };
      return typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'failed';
    } catch (error) {
      this.logger.warn(
        `Chatbot ${input.chatbotId}: helper ${helper} failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      return 'failed';
    }
  }
}
