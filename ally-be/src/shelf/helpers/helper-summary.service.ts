import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { LoggerService } from '../../logger/logger.service';
import { HELPER_SUMMARISE, renderPrompt } from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { maskForStaff } from '../../chatbot/privacy/staff-quotes';
import { HELPER_JOBS } from '../../llm/router/recipe/recipe.types';
import { helpersEnabled } from '../shelf-switch';
import { HELPER_DEFINITIONS } from './helper-definitions';

/** Decision 4: a chat ends at hand-over, or 30 minutes after the last message. */
export const CHAT_END_IDLE_MINUTES = 30;
/** The most chats summarised per sweep, and the most messages read per chat. */
const PER_SWEEP = 20;
const MAX_MESSAGES = 60;
const MAX_CHARS = 12_000;

export interface HelperSummary {
  summary: string;
  asks: string[];
  open_items: string[];
  /** The newest message it covers, so a chat that carries on gets a fresh one. */
  upto: string;
  reason: 'handover' | 'idle';
  at: string;
}

/** The chat as the summariser reads it: masked for staff, oldest first, trimmed to fit. */
export function maskedConversation(
  rows: { role: string; text: string | null }[],
  names: string[],
  now = new Date(),
): string {
  const lines = rows
    .filter((r) => r.text && r.text.trim() && r.text !== '[erased]')
    .map(
      (r) =>
        `${r.role === 'user' ? 'Person' : 'Bot'}: ${maskForStaff(r.text, now, names).trim()}`,
    );
  let out = lines.join('\n');
  // Keep the end of a long chat: that's what the team picks up.
  if (out.length > MAX_CHARS) out = out.slice(out.length - MAX_CHARS);
  return out;
}

/** The model's answer, read strictly; null if it isn't the fixed form. */
export function parseSummary(
  text: string,
): Pick<HelperSummary, 'summary' | 'asks' | 'open_items'> | null {
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    const list = (x: unknown) =>
      Array.isArray(x)
        ? x
            .filter((s): s is string => typeof s === 'string' && !!s.trim())
            .map((s) => s.trim().slice(0, 300))
            .slice(0, 8)
        : [];
    if (typeof v.summary !== 'string' || !v.summary.trim()) return null;
    return {
      summary: v.summary.trim().slice(0, 1200),
      asks: list(v.asks),
      open_items: list(v.open_items),
    };
  } catch {
    return null;
  }
}

/**
 * MESH5 §2c, the summariser: a short note for the bot's staff when a chat ends (hand-over, or 30
 * minutes after the last message, whichever comes first), written outside the person's wait from
 * masked text only, and kept on the conversation (`metadata.helperSummary`) for the Inbox. Bots
 * without the helper, and every bot while MESH_HELPERS_ENABLED is off, are never read.
 */
@Injectable()
export class HelperSummaryService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    HelperSummaryService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      '1min',
      'helper-chat-end-summary',
      async () => {
        await this.sweep();
      },
    );
  }

  /** The chats that ended since their last note, on bots with the summariser. */
  async due(limit = PER_SWEEP) {
    return (await this.dataSource.query(
      `SELECT c.id, c.chatbot_id, c.contact_id, c.last_message_at::text AS upto,
              CASE WHEN c.needs_person_since IS NOT NULL THEN 'handover' ELSE 'idle' END AS reason
         FROM chatbot_conversations c
         JOIN chatbots b ON b.id = c.chatbot_id
        WHERE b.recipe -> 'helpers' ? 'summarise'
          AND c.last_message_at > now() - interval '1 day'
          AND (c.needs_person_since IS NOT NULL
               OR c.last_message_at < now() - make_interval(mins => $1))
          AND (c.metadata -> 'helperSummary' ->> 'upto' IS NULL
               OR (c.metadata -> 'helperSummary' ->> 'upto')::timestamp < c.last_message_at)
        ORDER BY c.last_message_at ASC
        LIMIT $2`,
      [CHAT_END_IDLE_MINUTES, limit],
    )) as {
      id: string;
      chatbot_id: string;
      contact_id: string;
      upto: string;
      reason: HelperSummary['reason'];
    }[];
  }

  async sweep(): Promise<number> {
    if (!helpersEnabled() || !this.llm || !this.prompts) return 0;
    let done = 0;
    for (const chat of await this.due()) {
      try {
        if (await this.summarise(chat)) done += 1;
      } catch (error) {
        this.logger.warn(
          `Chatbot ${chat.chatbot_id}: chat-end summary failed: ${
            error instanceof Error ? error.name : 'unknown error'
          }`,
        );
      }
    }
    return done;
  }

  private async summarise(chat: {
    id: string;
    chatbot_id: string;
    contact_id: string;
    upto: string;
    reason: HelperSummary['reason'];
  }): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT role, text FROM (
         SELECT role, text, "createdAt", id FROM chatbot_messages
          WHERE conversation_id = $1 ORDER BY "createdAt" DESC, id DESC LIMIT $2
       ) m ORDER BY "createdAt" ASC, id ASC`,
      [chat.id, MAX_MESSAGES],
    )) as { role: string; text: string | null }[];
    const [contact] = (await this.dataSource.query(
      `SELECT display_name FROM chatbot_contacts WHERE id = $1`,
      [chat.contact_id],
    )) as { display_name: string | null }[];
    const conversation = maskedConversation(
      rows,
      contact?.display_name ? [contact.display_name] : [],
    );
    // As Postgres wrote it (no time zone), so the next sweep compares like with like.
    const upto = chat.upto;
    if (!conversation) {
      await this.store(chat.id, null, upto, chat.reason);
      return false;
    }
    const template = await this.prompts!.getPromptByCode(HELPER_SUMMARISE.code);
    if (!template) return false;
    const result = await this.llm!.complete({
      taskId: HELPER_JOBS.summarise,
      task: LlmTask.HELPER_SUMMARISE,
      promptCode: HELPER_SUMMARISE.code,
      system: renderPrompt(HELPER_SUMMARISE, template, { conversation }),
      prompt: 'Write the note now.',
      maxTokens: 600,
      temperature: 0,
      jsonMode: true,
      timeoutMs: HELPER_DEFINITIONS.summarise.budgetMs,
      usageMetadata: { chatbotId: chat.chatbot_id, helper: 'summarise' },
    });
    const parsed = parseSummary(result.text);
    // An unreadable answer is stored as "no note" for this point, so it isn't retried every minute.
    await this.store(chat.id, parsed, upto, chat.reason);
    return Boolean(parsed);
  }

  private async store(
    conversationId: string,
    parsed: ReturnType<typeof parseSummary>,
    upto: string,
    reason: HelperSummary['reason'],
  ) {
    const value = {
      ...(parsed ?? { summary: '', asks: [], open_items: [] }),
      upto,
      reason,
      at: new Date().toISOString(),
    } satisfies HelperSummary;
    await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{helperSummary}', $2::jsonb)
        WHERE id = $1`,
      [conversationId, JSON.stringify(value)],
    );
  }
}
