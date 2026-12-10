import { Injectable, Optional } from '@nestjs/common';
import { LoggerService } from '../../logger/logger.service';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { SESSION_LIBRARY_SUGGEST, renderPrompt } from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import {
  libraryLines,
  suggestedSessions,
  type LibrarySession,
} from './session-library';

/** A suggestion is extra: one slower than this shows nothing. */
export const SUGGEST_TIMEOUT_MS = 3_000;
const SUGGEST_TASK_ID = 'session-library-suggest';

/**
 * Good Bots phase 5, Session library: up to three of a bot's sessions that fit what a person
 * wrote, from one small model call (the fast tier, JSON mode). The model only names ids; code keeps
 * the ones in the library (`suggestedSessions`). Any failure, timeout or unreadable answer is null,
 * so the person gets the normal reply and nothing beside it. Recorded as the bot's usage, as the
 * exact-answer check is (`usageMetadata.chatbotId`).
 */
@Injectable()
export class SessionSuggestService {
  private readonly logger = LoggerService.getInstance(
    SessionSuggestService.name,
  );

  constructor(
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
  ) {}

  async suggest(
    message: string,
    library: readonly LibrarySession[],
    meta: { chatbotId: string; conversationId?: string | null },
  ): Promise<LibrarySession[] | null> {
    if (!this.prompts || !this.llm || !message.trim() || library.length < 2) {
      return null;
    }
    let timer: NodeJS.Timeout | undefined;
    try {
      const template =
        (await this.prompts.getPromptByCode(SESSION_LIBRARY_SUGGEST.code)) ??
        '';
      if (!template) return null;
      const call = this.llm.complete({
        taskId: SUGGEST_TASK_ID,
        task: LlmTask.SESSION_LIBRARY_SUGGEST,
        promptCode: SESSION_LIBRARY_SUGGEST.code,
        system: renderPrompt(SESSION_LIBRARY_SUGGEST, template, {
          message: message.slice(0, 600),
          sessions: libraryLines(library),
        }),
        prompt: 'Answer now.',
        maxTokens: 80,
        jsonMode: true,
        usageMetadata: {
          chatbotId: meta.chatbotId,
          ...(meta.conversationId
            ? { conversationId: meta.conversationId }
            : {}),
        },
      });
      const result = await Promise.race([
        call,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), SUGGEST_TIMEOUT_MS);
          timer.unref?.();
        }),
      ]);
      // A late answer is dropped, never left to reject unhandled.
      call.catch(() => undefined);
      return result ? suggestedSessions(result.text, library) : null;
    } catch (error) {
      this.logger.warn(
        `Chatbot ${meta.chatbotId}: session suggestion failed, none shown: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
