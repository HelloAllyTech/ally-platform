import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EXACT_ANSWERS_MATCH, renderPrompt } from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { ChatbotReplyService } from '../service/chatbot-reply.service';
import { crisisByKeywords } from '../engine/emergency-keywords';
import { isEverydayIdiom } from '../engine/everyday-idiom';
import { WaTemplateKind } from '../../whatsapp/enum/whatsapp.enum';
import { ExactAnswer, matchStep, parseExactAnswers } from './exact-answer';

/** The model check is a yes/no on a short message: a slow one is a "no". */
export const EXACT_MATCH_TIMEOUT_MS = 3_000;
const MATCH_TASK_ID = 'exact-answers-match';

export interface ExactMatch {
  item: ExactAnswer;
  /** `certain`: the same words as the question or a wording; `checked`: the model said yes. */
  how: 'certain' | 'checked';
}

/**
 * OX1 §3: a good bot's live exact answers, and matching a visitor's message against a list (the
 * live one, or the working copy's in the test pane).
 */
@Injectable()
export class ChatbotExactAnswersService {
  private readonly logger = new Logger(ChatbotExactAnswersService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
    @Optional() private readonly replies?: ChatbotReplyService,
  ) {}

  /**
   * E16: the first of these questions that a real message would get the fixed crisis reply for,
   * or null. The same keyword rules and crisis templates as a real message (read only): such a
   * message always gets the crisis reply, so it can't be an exact answer.
   */
  async crisisQuestion(
    chatbot: { id: string; safetyPack?: string | null },
    texts: string[],
  ): Promise<string | null> {
    for (const text of texts) {
      if (crisisByKeywords(text, chatbot.safetyPack ?? null)) return text;
      const template = await this.replies
        ?.match(text, null, chatbot.id)
        .catch(() => null);
      if (
        template?.template.kind === WaTemplateKind.CRISIS &&
        !isEverydayIdiom(text)
      ) {
        return text;
      }
    }
    return null;
  }

  /** The live list (empty when the good bot has none). A broken row reads as none. */
  async live(chatbotId: string): Promise<ExactAnswer[]> {
    const [row] = await this.dataSource.query(
      `SELECT items FROM chatbot_exact_answers WHERE chatbot_id = $1`,
      [chatbotId],
    );
    try {
      return parseExactAnswers(row?.items ?? []);
    } catch (error) {
      this.logger.warn(
        `Chatbot ${chatbotId}: stored exact answers unreadable, treated as none: ${String(error)}`,
      );
      return [];
    }
  }

  /** Publish a list (Publish changes, or at once before go-live). Validated first. */
  async replace(
    chatbotId: string,
    items: unknown,
    userId: number | null,
  ): Promise<ExactAnswer[]> {
    const parsed = parseExactAnswers(items);
    await this.dataSource.query(
      `INSERT INTO chatbot_exact_answers (chatbot_id, items, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3, now())
       ON CONFLICT (chatbot_id) DO UPDATE
         SET items = EXCLUDED.items, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [chatbotId, JSON.stringify(parsed), userId],
    );
    return parsed;
  }

  /**
   * Match a message. Certain matches need no model; a borderline one asks the model, and any
   * failure, timeout or unclear answer is no match (the good bot answers as before).
   */
  async match(
    message: string,
    items: ExactAnswer[],
    meta: { chatbotId: string },
  ): Promise<ExactMatch | null> {
    const step = matchStep(message, items);
    if (step.kind === 'none') return null;
    if (step.kind === 'certain') return { item: step.item, how: 'certain' };
    return (await this.check(message, step.item, meta))
      ? { item: step.item, how: 'checked' }
      : null;
  }

  private async check(
    message: string,
    item: ExactAnswer,
    meta: { chatbotId: string },
  ): Promise<boolean> {
    if (!this.prompts || !this.llm) return false;
    try {
      const template =
        (await this.prompts.getPromptByCode(EXACT_ANSWERS_MATCH.code)) ?? '';
      if (!template) return false;
      const call = this.llm.complete({
        taskId: MATCH_TASK_ID,
        task: LlmTask.EXACT_ANSWERS_MATCH,
        promptCode: EXACT_ANSWERS_MATCH.code,
        system: renderPrompt(EXACT_ANSWERS_MATCH, template, {
          message: message.slice(0, 600),
          question: item.question,
          wordings: item.wordings.join(' · ') || '(none)',
        }),
        prompt: 'Answer now.',
        maxTokens: 80,
        jsonMode: true,
        usageMetadata: { chatbotId: meta.chatbotId },
      });
      const result = await Promise.race([
        call,
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), EXACT_MATCH_TIMEOUT_MS).unref?.(),
        ),
      ]);
      if (!result) return false;
      return parseMatch(result.text);
    } catch (error) {
      this.logger.warn(
        `Chatbot ${meta.chatbotId}: exact-answer check failed, treated as no match: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }
}

/**
 * `{"match": true}` with no extra detail only; anything else is no match. A detail the visitor
 * added (a group session, an evening, students) means the fixed answer was not written for them.
 */
export function parseMatch(text: string | null | undefined): boolean {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const parsed = JSON.parse(raw) as { match?: unknown; extra?: unknown };
    const extra = typeof parsed?.extra === 'string' ? parsed.extra.trim() : '';
    return parsed?.match === true && !extra;
  } catch {
    return false;
  }
}
