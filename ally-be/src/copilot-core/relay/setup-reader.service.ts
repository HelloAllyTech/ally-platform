import { Injectable, Optional } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import {
  ASSISTANT_COPILOT_SETUP_READ,
  renderPrompt,
} from 'src/prompt/contracts';

/** One line of the setup checklist, as the reader sees it. */
export interface SetupReadItem {
  id: string;
  question: string;
  /** `text`, `phone`, `yes_no`, `choices: A, B`, `languages`… */
  answeredBy: string;
  /** What is saved now, or null when it is open. */
  saved: string | null;
  /** Why it matters and what to write: all a "why do you need this?" is answered from. */
  note?: string | null;
}

export type SetupReadType = 'answers' | 'request' | 'question' | 'off_topic';

export interface SetupRead {
  type: SetupReadType;
  items: Array<{ id: string; value: string; confidence: number }>;
  reply: string;
}

/** The longest the lane waits for the read before the word patterns take the message. */
export const SETUP_READ_TIMEOUT_MS = 3_000;
/** At or above this an answer is saved; below it the person is asked, never guessed for. */
export const SETUP_READ_CONFIDENT = 0.75;
/** A longer message (a pasted passage) is not sent. */
export const SETUP_READ_MAX_CHARS = 1_500;

const TYPES: readonly SetupReadType[] = [
  'answers',
  'request',
  'question',
  'off_topic',
];

/**
 * The model's answer as code trusts it: a known type, and only items whose id is on the
 * checklist, with a value and a confidence between 0 and 1. Anything else is null, which the
 * lane treats as "the read failed" and falls back on.
 */
export function parseSetupRead(
  text: string,
  ids: ReadonlySet<string>,
): SetupRead | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!TYPES.includes(o.type as SetupReadType)) return null;
  if (o.items !== undefined && !Array.isArray(o.items)) return null;
  const items: SetupRead['items'] = [];
  for (const it of (o.items as unknown[]) ?? []) {
    // An item code can't use (an id that isn't on the checklist, no value) is dropped, never
    // repaired; the rest of the read stands.
    if (!it || typeof it !== 'object') continue;
    const { id, value, confidence } = it as Record<string, unknown>;
    if (typeof id !== 'string' || !ids.has(id)) continue;
    if (typeof value !== 'string' || !value.trim()) continue;
    const sure =
      typeof confidence === 'number' && confidence >= 0 && confidence <= 1
        ? confidence
        : 0;
    // One value an item: a second mention of the same item keeps the last one (a correction).
    const at = items.findIndex((x) => x.id === id);
    if (at >= 0) items.splice(at, 1);
    items.push({ id, value: value.trim(), confidence: sure });
  }
  if (o.type === 'answers' && !items.length) return null;
  return {
    type: o.type as SetupReadType,
    items: o.type === 'answers' ? items : [],
    reply: typeof o.reply === 'string' ? o.reply.trim().slice(0, 400) : '',
  };
}

@Injectable()
export class SetupReaderService {
  constructor(
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    @Optional() private readonly logger?: LoggerService,
  ) {}

  /** The read, or null when it failed, timed out or came back in a shape code can't trust. */
  async read(
    chatbotId: string,
    input: {
      checklist: SetupReadItem[];
      current: string | null;
      message: string;
    },
  ): Promise<SetupRead | null> {
    const started = Date.now();
    try {
      const template = await this.prompts.getPromptByCode(
        ASSISTANT_COPILOT_SETUP_READ.code,
      );
      if (!template) return null;
      const checklist = input.checklist
        .map(
          (i) =>
            `${i.id} | ${i.question} | ${i.answeredBy} | ${i.saved ?? '(open)'} | ${i.note ?? ''}`,
        )
        .join('\n');
      const call = this.llm.complete({
        taskId: 'assistant-copilot-setup-read',
        task: LlmTask.ASSISTANT_COPILOT_SETUP_READ,
        promptCode: ASSISTANT_COPILOT_SETUP_READ.code,
        system: renderPrompt(ASSISTANT_COPILOT_SETUP_READ, template, {
          checklist,
          current: input.current ?? '(none)',
          message: input.message,
        }),
        prompt: 'Read the message now.',
        maxTokens: 400,
        temperature: 0,
        thinkingLevel: 'minimal',
        jsonMode: true,
        timeoutMs: SETUP_READ_TIMEOUT_MS,
        chatbotId,
        usageMetadata: { chatbotId },
      });
      let timer: NodeJS.Timeout | undefined;
      const result = await Promise.race([
        call,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), SETUP_READ_TIMEOUT_MS);
        }),
      ]).finally(() => clearTimeout(timer));
      // A late answer is dropped; its rejection must not go unhandled.
      call.catch(() => undefined);
      if (!result) {
        this.logger?.warn(
          `[COPILOT_SETUP_READ] timed out after ${Date.now() - started} ms`,
        );
        return null;
      }
      const read = parseSetupRead(
        result.text,
        new Set(input.checklist.map((i) => i.id)),
      );
      // Ids and counts only: never the message or a value.
      this.logger?.info(
        `[COPILOT_SETUP_READ] ${read ? read.type : 'invalid'} items=${read?.items.length ?? 0} ms=${Date.now() - started} model=${result.model}`,
      );
      return read;
    } catch (error) {
      this.logger?.warn(
        `[COPILOT_SETUP_READ] failed: ${String(error).slice(0, 160)}`,
      );
      return null;
    }
  }
}
