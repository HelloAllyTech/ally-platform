import { Injectable } from '@nestjs/common';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { stripMarkdownFences } from 'src/learn/util/autofill-shared.util';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  ROLEPLAY_LAB_REPLY_SUGGESTIONS,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { RoleplayLabBuildService } from './roleplay-lab-build.service';

/** AI-task-registry row id; the key for per-task model config. */
const AI_TASK_ID = 'roleplay-lab-reply-suggestions';
const MAX_TOKENS = 400;
const TIMEOUT_MS = 20_000;
/** Turns before the last one the model reads, and how much of each. */
const CONTEXT_TURNS = 8;
const TURN_CHARS = 1500;
/** Builder messages whose replies are remembered (one entry each, a few hundred bytes). */
const REMEMBERED = 300;
const MAX_REPLIES = 3;
const MAX_REPLY_CHARS = 200;

export interface RoleplayLabReplySuggestions {
  /** The builder message the replies answer; null when the builder isn't waiting. */
  turn: string | null;
  replies: string[];
}

interface Turn {
  id?: unknown;
  role?: unknown;
  text?: unknown;
}

const NONE: RoleplayLabReplySuggestions = { turn: null, replies: [] };

/** The replies in the model's answer, cleaned; none when it is not an answer. */
export function parseReplies(text: string): string[] {
  try {
    const answer = JSON.parse(stripMarkdownFences(text)) as {
      replies?: unknown;
    };
    if (!Array.isArray(answer.replies)) return [];
    const replies = answer.replies
      .filter((reply): reply is string => typeof reply === 'string')
      .map((reply) => reply.trim())
      .filter((reply) => reply && reply.length <= MAX_REPLY_CHARS);
    return [...new Set(replies)].slice(0, MAX_REPLIES);
  } catch {
    return [];
  }
}

/** The chat before the last message, as the model reads it. */
export function transcript(turns: Turn[]): string {
  return turns
    .slice(-CONTEXT_TURNS)
    .filter((turn) => typeof turn.text === 'string' && turn.text.trim())
    .map(
      (turn) =>
        `${turn.role === 'user' ? 'Trainer' : 'Builder'}: ${(turn.text as string).trim().slice(0, TURN_CHARS)}`,
    )
    .join('\n\n');
}

/**
 * One-click replies under the builder's last message in the Build tab's chat,
 * while the builder waits for the trainer. One model call per builder message:
 * the replies are kept by message, and asking again (the chat re-reads the
 * build every few seconds) returns them without a call.
 */
@Injectable()
export class RoleplayLabSuggestionsService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabSuggestionsService.name,
  );
  private readonly remembered = new Map<string, Promise<string[]>>();

  constructor(
    private readonly builds: RoleplayLabBuildService,
    private readonly prompts: PromptSharedService,
    private readonly llm: LlmCompletionService,
  ) {}

  async forBuild(id: string): Promise<RoleplayLabReplySuggestions> {
    const build = await this.builds.read(id);
    const turns = (Array.isArray(build.turns) ? build.turns : []) as Turn[];
    const last = turns[turns.length - 1];
    if (
      build.busy ||
      build.offline ||
      !last ||
      last.role !== 'assistant' ||
      typeof last.id !== 'string' ||
      typeof last.text !== 'string' ||
      !last.text.trim()
    ) {
      return NONE;
    }
    const key = `${id}:${last.id}`;
    let replies = this.remembered.get(key);
    if (!replies) {
      replies = this.suggest(turns.slice(0, -1), last.text);
      this.remember(key, replies);
    }
    return { turn: last.id, replies: await replies };
  }

  private remember(key: string, replies: Promise<string[]>): void {
    this.remembered.set(key, replies);
    // Not kept when nothing came back, so the next read tries again.
    void replies.then((got) => {
      if (got.length === 0) this.remembered.delete(key);
    });
    while (this.remembered.size > REMEMBERED) {
      const oldest = this.remembered.keys().next().value;
      if (oldest === undefined) break;
      this.remembered.delete(oldest);
    }
  }

  private async suggest(before: Turn[], last: string): Promise<string[]> {
    try {
      const template = await this.prompts.getPromptByCode(
        ROLEPLAY_LAB_REPLY_SUGGESTIONS.code,
      );
      if (!template) return [];
      const result = await this.llm.complete({
        taskId: AI_TASK_ID,
        task: LlmTask.ROLEPLAY_LAB_REPLY_SUGGESTIONS,
        promptCode: ROLEPLAY_LAB_REPLY_SUGGESTIONS.code,
        system: renderPrompt(ROLEPLAY_LAB_REPLY_SUGGESTIONS, template, {
          conversation: transcript(before),
          last: last.trim().slice(0, TURN_CHARS * 2),
        }),
        prompt: 'Suggest the replies now.',
        maxTokens: MAX_TOKENS,
        timeoutMs: TIMEOUT_MS,
        jsonMode: true,
      });
      return parseReplies(result.text);
    } catch (error) {
      // Suggestions are a convenience: the chat works without them.
      this.logger.warn(
        `[ROLEPLAY_LAB_SUGGESTIONS] none this time: ${(error as Error).message}`,
      );
      return [];
    }
  }
}
