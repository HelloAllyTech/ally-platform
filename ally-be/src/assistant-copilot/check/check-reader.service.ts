import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BOOKING_STEP } from '../../bot-draft/scorecard/scorecard.service';
import { can } from '../../chatbot/access/chatbot-roles';
import {
  ChatbotCapability,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { ERASED_PREFIX, ERASED_TEXT } from '../../chatbot/privacy/erased';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { maskPersonalText } from '../../knowledge-base/privacy/pii-scan';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import {
  ASSISTANT_COPILOT_CHECK_REDACT,
  renderPrompt,
} from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';
import { AssistantCopilotMeteringService } from '../service/assistant-copilot-metering.service';
import { ChangeEventService } from '../service/change-event.service';
import {
  CHECK_DAYS,
  CHECK_EXCERPTS,
  CHECK_GAPS,
  CheckCounts,
  CheckGap,
  CheckQuote,
  CheckRead,
  excerptText,
  parseRemoved,
  RawExcerpt,
  ReadingState,
  readingState,
} from './check';

const TASK_ID = 'assistant-copilot-check-redact';

interface BotRow {
  id: string;
  name: string;
  status: string;
  createdBy: number | null;
  copilotReadsChats: boolean;
  reviewNoticeAt: Date | null;
}

/** What the Check card on the copilot shows. */
export interface CheckStatus {
  live: boolean;
  reading: ReadingState;
  noticeSince: string | null;
  /** An owner may switch reading off or add the review line. */
  canManage: boolean;
  counts: CheckCounts;
}

/**
 * Good Bots phase 3, Check mode: what the copilot reads once a bot is live. Counts and unanswered
 * questions always; excerpts only when the owner has not switched reading off and only from
 * conversations that began after the start notice said they may be reviewed. Each excerpt is
 * masked by code, then by the personal-details remover; a failure shows none. A conversation that
 * reached the safety check is counted, never read.
 */
@Injectable()
export class CheckReaderService {
  private readonly logger = new Logger(CheckReaderService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly changes: ChangeEventService,
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    private readonly metering: AssistantCopilotMeteringService,
  ) {}

  /** The Check card: state, counts for the week, and whether this person may change reading. */
  async status(chatbotId: string, userId: number): Promise<CheckStatus> {
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    const bot = await this.bot(chatbotId);
    return {
      live: bot.status !== ChatbotStatus.DRAFT,
      reading: readingState(bot),
      noticeSince: bot.reviewNoticeAt
        ? new Date(bot.reviewNoticeAt).toISOString()
        : null,
      canManage: can(roles, ChatbotCapability.MANAGE_PEOPLE),
      counts: await this.counts(bot),
    };
  }

  /** The owner switches the copilot's reading of conversations on or off. */
  async setReading(chatbotId: string, on: boolean, userId: number) {
    await this.assertOwner(chatbotId, userId);
    await this.dataSource.query(
      `UPDATE chatbots SET copilot_reads_chats = $2, "updatedAt" = now() WHERE id = $1`,
      [chatbotId, on],
    );
    await this.changes.record({
      chatbotId,
      area: ChangeArea.ACTIVITY,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: 'copilot_reads_chats',
      // COPY: needs approval
      label: 'Copilot reads conversations',
      summary: on
        ? 'The copilot reads conversations again, with personal details removed'
        : 'The copilot no longer reads conversations, only counts and unanswered questions',
      detail: { on },
    });
    return this.status(chatbotId, userId);
  }

  /** The owner adds the review line to the start notice; reading starts from now. */
  async addReviewNotice(chatbotId: string, userId: number) {
    await this.assertOwner(chatbotId, userId);
    const rows = (await this.dataSource.query(
      `UPDATE chatbots SET review_notice_at = now(), "updatedAt" = now()
        WHERE id = $1 AND review_notice_at IS NULL RETURNING id`,
      [chatbotId],
    )) as unknown;
    const changed = Array.isArray(rows)
      ? Array.isArray(rows[0])
        ? rows[0].length > 0
        : rows.length > 0
      : false;
    if (changed) {
      await this.changes.record({
        chatbotId,
        area: ChangeArea.ACTIVITY,
        origin: ChangeOrigin.FORM,
        actor: ChangeActor.PERSON,
        userId,
        field: 'review_notice_at',
        // COPY: needs approval
        label: 'Start notice',
        summary:
          'Added to the start notice: conversations may be reviewed, with personal details removed, to improve this bot',
        detail: { added: true },
      });
    }
    return this.status(chatbotId, userId);
  }

  /** The read_conversations tool. The turn has already checked the person may build. */
  async read(chatbotId: string): Promise<CheckRead> {
    const bot = await this.bot(chatbotId);
    const reading = readingState(bot);
    const [counts, gaps] = await Promise.all([
      this.counts(bot),
      this.gaps(chatbotId),
    ]);
    if (reading !== 'on' || bot.status === ChatbotStatus.DRAFT) {
      return { reading, counts, gaps, quotes: [] };
    }
    const raw = await this.excerpts(bot);
    if (!raw.length) return { reading, counts, gaps, quotes: [] };
    const removed = await this.remove(bot, raw);
    if (!removed) {
      return {
        reading,
        counts,
        gaps,
        quotes: [],
        unreadable: 'remover_unavailable',
      };
    }
    return { reading, counts, gaps, quotes: await this.keep(bot, removed) };
  }

  /**
   * Quotes by id, for the thread: only those whose chat still holds its words. A quote whose
   * message was erased or deleted comes back missing, so the panel says it went with the chat.
   */
  async quotesFor(ids: string[]): Promise<Map<string, string>> {
    const wanted = [...new Set(ids)].filter((id) =>
      /^[0-9a-f-]{36}$/i.test(id),
    );
    if (!wanted.length) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT q.id, q.text
         FROM copilot_quotes q
         JOIN chatbot_messages m ON m.id = q.message_id
        WHERE q.id = ANY($1::uuid[])
          AND m.text <> $2 AND left(m.text, length($3)) <> $3`,
      [wanted, ERASED_TEXT, ERASED_PREFIX],
    )) as { id: string; text: string }[];
    return new Map(rows.map((r) => [r.id, r.text]));
  }

  private async assertOwner(chatbotId: string, userId: number) {
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    if (!can(roles, ChatbotCapability.MANAGE_PEOPLE)) {
      throw new ForbiddenException({
        errorCode: 'owner_only',
        // COPY: needs approval
        message: 'Only an owner can change what the copilot reads.',
      });
    }
  }

  private async bot(chatbotId: string): Promise<BotRow> {
    const rows = (await this.dataSource.query(
      `SELECT id, name, status, created_by AS "createdBy",
              copilot_reads_chats AS "copilotReadsChats",
              review_notice_at AS "reviewNoticeAt"
         FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as BotRow[];
    if (!rows[0]) throw new ForbiddenException('That good bot was not found.');
    return rows[0];
  }

  private async counts(bot: BotRow): Promise<CheckCounts> {
    // RX1 F1: `o` is the week's conversations; `c` is the question's own conversation, the alias
    // BOOKING_STEP reads (it used to resolve to the outer, ungrouped row and the query failed).
    const rows = (await this.dataSource.query(
      `SELECT count(*)::int AS conversations,
              count(*) FILTER (WHERE $3::timestamp IS NOT NULL AND $4::boolean
                                 AND o.started_at >= $3 AND o.safety_at IS NULL)::int AS readable,
              count(*) FILTER (WHERE o.safety_at IS NOT NULL)::int AS safety,
              count(*) FILTER (WHERE o.needs_person_since IS NOT NULL
                                  OR o.handled_by_user_id IS NOT NULL)::int AS handovers,
              (SELECT count(*)::int FROM wa_unanswered_questions q
                 JOIN chatbot_conversations c ON c.id = q.conversation_id
                WHERE c.chatbot_id = $1 AND q.status = 'open'
                  AND q."createdAt" >= now() - interval '30 days'
                  AND ${BOOKING_STEP} = false) AS unanswered
         FROM chatbot_conversations o
        WHERE o.chatbot_id = $1 AND o.started_at >= now() - make_interval(days => $2)`,
      [bot.id, CHECK_DAYS, bot.reviewNoticeAt, bot.copilotReadsChats],
    )) as Omit<CheckCounts, 'days'>[];
    const r = rows[0];
    return {
      days: CHECK_DAYS,
      conversations: r?.conversations ?? 0,
      readable: r?.readable ?? 0,
      safety: r?.safety ?? 0,
      handovers: r?.handovers ?? 0,
      unanswered: r?.unanswered ?? 0,
    };
  }

  /** Open unanswered questions, most asked first, with personal details masked by code. */
  private async gaps(chatbotId: string): Promise<CheckGap[]> {
    const rows = (await this.dataSource.query(
      `SELECT lower(trim(q.question_text)) AS key, min(q.question_text) AS question,
              count(*)::int AS count
         FROM wa_unanswered_questions q
         JOIN chatbot_conversations c ON c.id = q.conversation_id
        WHERE c.chatbot_id = $1 AND q.status = 'open'
          AND q."createdAt" >= now() - interval '30 days'
          AND q.question_text <> $3
          AND ${BOOKING_STEP} = false
        GROUP BY 1 ORDER BY count(*) DESC, max(q."createdAt") DESC LIMIT $2`,
      [chatbotId, CHECK_GAPS, ERASED_TEXT],
    )) as { question: string; count: number }[];
    return rows
      .map((r) => ({
        question: maskPersonalText(r.question).trim().slice(0, 200),
        count: r.count,
      }))
      .filter((g) => g.question);
  }

  /** A person's messages and the reply after each: newest first, at most two per conversation. */
  private async excerpts(bot: BotRow): Promise<RawExcerpt[]> {
    const rows = (await this.dataSource.query(
      `SELECT m.id AS "messageId", m.conversation_id AS "conversationId", m.text AS asked,
              (SELECT r.text FROM chatbot_messages r
                WHERE r.conversation_id = m.conversation_id AND r."createdAt" > m."createdAt"
                  AND r.role IN ('assistant', 'agent_human')
                ORDER BY r."createdAt" ASC LIMIT 1) AS replied
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE c.chatbot_id = $1 AND c.started_at >= $2
          AND c.started_at >= now() - make_interval(days => $3)
          AND c.safety_at IS NULL
          AND m.role = 'user' AND length(trim(m.text)) >= 8
          AND m.text <> $4 AND left(m.text, length($5)) <> $5
        ORDER BY m."createdAt" DESC LIMIT 60`,
      [bot.id, bot.reviewNoticeAt, CHECK_DAYS, ERASED_TEXT, ERASED_PREFIX],
    )) as RawExcerpt[];
    const perConversation = new Map<string, number>();
    const picked: RawExcerpt[] = [];
    for (const row of rows) {
      const n = perConversation.get(row.conversationId) ?? 0;
      if (n >= 2) continue;
      perConversation.set(row.conversationId, n + 1);
      picked.push(row);
      if (picked.length >= CHECK_EXCERPTS) break;
    }
    return picked;
  }

  /** The personal-details remover, after the code mask. Null on any failure: show nothing. */
  private async remove(
    bot: BotRow,
    raw: RawExcerpt[],
  ): Promise<{ excerpt: RawExcerpt; text: string }[] | null> {
    const items = raw.map((excerpt, i) => ({
      id: `e${i + 1}`,
      excerpt,
      text: excerptText(
        maskPersonalText(excerpt.asked),
        excerpt.replied ? maskPersonalText(excerpt.replied) : null,
      ),
    }));
    try {
      const template = await this.prompts.getPromptByCode(
        ASSISTANT_COPILOT_CHECK_REDACT.code,
      );
      if (!template) return null;
      const result = await this.llm.complete({
        taskId: TASK_ID,
        task: LlmTask.ASSISTANT_COPILOT_CHECK_REDACT,
        promptCode: ASSISTANT_COPILOT_CHECK_REDACT.code,
        system: renderPrompt(ASSISTANT_COPILOT_CHECK_REDACT, template, {
          excerpts: JSON.stringify(
            items.map(({ id, text }) => ({ id, text })),
            null,
            1,
          ),
          organisation: bot.name,
        }),
        prompt: 'Answer now.',
        maxTokens: 2_000,
        jsonMode: true,
        usageMetadata: { chatbotId: bot.id },
      });
      void this.metering
        .record({
          chatbotId: bot.id,
          creatorUserId: Number(bot.createdBy ?? 0),
          runId: `check-redact-${Date.now()}`,
          step: 3_100,
          provider: result.provider,
          model: result.model,
          usage: result.usage,
          taskId: TASK_ID,
          llmTask: LlmTask.ASSISTANT_COPILOT_CHECK_REDACT,
          analyticsRecorded: true,
        })
        .catch(() => undefined);
      const kept = parseRemoved(
        result.text,
        items.map((i) => i.id),
      );
      if (!kept) return null;
      return items
        .filter((i) => kept.has(i.id))
        .map((i) => ({ excerpt: i.excerpt, text: kept.get(i.id)! }));
    } catch (error) {
      this.logger.warn(
        `Check ${bot.id}: remover failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  /** Stores the quotes apart from the thread, so they go when their chat does. */
  private async keep(
    bot: BotRow,
    removed: { excerpt: RawExcerpt; text: string }[],
  ): Promise<CheckQuote[]> {
    if (!removed.length) return [];
    const values: unknown[] = [];
    const tuples = removed.map((r, i) => {
      values.push(
        bot.id,
        r.excerpt.messageId,
        r.excerpt.conversationId,
        r.text,
      );
      const b = i * 4;
      return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4})`;
    });
    const rows = (await this.dataSource.query(
      `INSERT INTO copilot_quotes (chatbot_id, message_id, conversation_id, text)
       VALUES ${tuples.join(', ')} RETURNING id`,
      values,
    )) as { id: string }[];
    return rows.map((row, i) => ({
      id: row.id,
      ref: `q${i + 1}`,
      text: removed[i].text,
    }));
  }
}
