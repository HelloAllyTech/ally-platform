import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { LoggerService } from '../../logger/logger.service';
import {
  PRACTICE_STEP_CHARACTER_TURN,
  PRACTICE_STEP_FEEDBACK,
  PRACTICE_STEP_HINT,
  renderPrompt,
} from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import type { ReplyLanguage } from '../engine/reply-language';
import {
  cleanCharacterLine,
  clipLine,
  difficultyWords,
  languageWords,
  parseFeedback,
  PracticeFeedback,
  PracticeLine,
  sceneWords,
  twistWords,
} from './session-practice';
import type { SessionStep } from './session-script';

/** A character line or a hint that takes longer than this is a failure: the person isn't left waiting. */
export const PRACTICE_LINE_TIMEOUT_MS = 10_000;
export const PRACTICE_FEEDBACK_TIMEOUT_MS = 15_000;

/** The AI task registry rows (`ai-task-registry.constants.ts`). */
export const PRACTICE_TASK_IDS = {
  character: 'practice-step-character',
  hint: 'practice-step-hint',
  feedback: 'practice-step-feedback',
} as const;

export interface PracticeAsk {
  step: SessionStep;
  attempt: number;
  lines: PracticeLine[];
  language: ReplyLanguage;
  chatbotId: string;
}

/**
 * Good Bots phase 5: the practice step's three model calls, made from ally-be on the platform's
 * fast tier with the Skills Store's prompts. No documents are ever sent. Each returns null on any
 * failure or timeout; the caller has a fixed line for each.
 */
@Injectable()
export class PracticeModelService {
  private readonly logger = LoggerService.getInstance(
    PracticeModelService.name,
  );

  constructor(
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
  ) {}

  /** The character's next line, cleaned of any label the model added; null on failure. */
  async characterLine(ask: PracticeAsk): Promise<string | null> {
    const character = ask.step.character!;
    const template = await this.template(PRACTICE_STEP_CHARACTER_TURN.code);
    if (!template) return null;
    const text = await this.complete(
      ask,
      'character',
      PRACTICE_STEP_CHARACTER_TURN.code,
      renderPrompt(PRACTICE_STEP_CHARACTER_TURN, template, {
        name: character.name,
        brief: character.brief,
        difficulty: difficultyWords(ask.step.difficulty),
        twist: twistWords(ask.step, ask.attempt),
        language: languageWords(ask.language),
        scene: sceneWords(character.name, ask.lines),
      }),
      { maxTokens: 220, timeoutMs: PRACTICE_LINE_TIMEOUT_MS },
    );
    const line = cleanCharacterLine(text, character.name);
    return line || null;
  }

  /** A one-line hint; null on failure. */
  async hint(ask: PracticeAsk): Promise<string | null> {
    const character = ask.step.character!;
    const template = await this.template(PRACTICE_STEP_HINT.code);
    if (!template) return null;
    const text = await this.complete(
      ask,
      'hint',
      PRACTICE_STEP_HINT.code,
      renderPrompt(PRACTICE_STEP_HINT, template, {
        name: character.name,
        brief: character.brief,
        language: languageWords(ask.language),
        scene: sceneWords(character.name, ask.lines) || '(not started yet)',
      }),
      { maxTokens: 120, timeoutMs: PRACTICE_LINE_TIMEOUT_MS },
    );
    const hint = clipLine(text, 300);
    return hint || null;
  }

  /** The feedback in its fixed shape; null when it can't be written or read. */
  async feedback(ask: PracticeAsk): Promise<PracticeFeedback | null> {
    const character = ask.step.character!;
    const template = await this.template(PRACTICE_STEP_FEEDBACK.code);
    if (!template) return null;
    const text = await this.complete(
      ask,
      'feedback',
      PRACTICE_STEP_FEEDBACK.code,
      renderPrompt(PRACTICE_STEP_FEEDBACK, template, {
        name: character.name,
        brief: character.brief,
        goal: ask.step.text,
        language: languageWords(ask.language),
        scene: sceneWords(character.name, ask.lines),
      }),
      {
        maxTokens: 700,
        timeoutMs: PRACTICE_FEEDBACK_TIMEOUT_MS,
        jsonMode: true,
      },
    );
    return parseFeedback(text);
  }

  private async template(code: string): Promise<string | null> {
    if (!this.prompts || !this.llm) return null;
    try {
      return (await this.prompts.getPromptByCode(code)) || null;
    } catch {
      return null;
    }
  }

  private async complete(
    ask: PracticeAsk,
    call: keyof typeof PRACTICE_TASK_IDS,
    promptCode: string,
    system: string,
    options: { maxTokens: number; timeoutMs: number; jsonMode?: boolean },
  ): Promise<string | null> {
    try {
      const result = await Promise.race([
        this.llm!.complete({
          taskId: PRACTICE_TASK_IDS[call],
          task: LlmTask.PRACTICE_STEP,
          promptCode,
          system,
          prompt: call === 'feedback' ? 'Answer now.' : 'Go on.',
          maxTokens: options.maxTokens,
          ...(options.jsonMode ? { jsonMode: true } : {}),
          usageMetadata: { chatbotId: ask.chatbotId, practice: call },
        }),
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), options.timeoutMs).unref?.(),
        ),
      ]);
      // A cut or refused answer is no answer: half a line, or the model's refusal, is never shown.
      if (
        !result ||
        result.stopReason === 'max_tokens' ||
        result.stopReason === 'refusal'
      ) {
        return null;
      }
      return result.text;
    } catch (error) {
      this.logger.warn(
        `Chatbot ${ask.chatbotId}: practice ${call} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
