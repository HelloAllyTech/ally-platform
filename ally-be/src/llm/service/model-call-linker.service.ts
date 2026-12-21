import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { ModelCallService } from './model-call.service';
import { replyLanguageOf } from 'src/chatbot/engine/reply-language';

/** How far back each hourly pass looks. Overlaps the last pass; every update is idempotent. */
const LINK_WINDOW_HOURS = 48;
/** Thumbs can come days after the reply. */
const THUMBS_WINDOW_DAYS = 14;
/** A handover within this long of the answering call is counted against it. */
const HANDOVER_WINDOW_MIN = 30;
/** A visitor asking the same thing again within this long. */
const ASKED_AGAIN_WINDOW_MIN = 10;
/** Word overlap (Jaccard) at or above which two messages are the same question. */
const ASKED_AGAIN_OVERLAP = 0.8;

/** Lower case, letters and digits only (any script), single spaces. */
export const normalisedQuestion = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();

/** Whether a visitor's message repeats their previous one. Exported for tests. */
export const asksAgain = (previous: string, next: string): boolean => {
  const a = normalisedQuestion(previous);
  const b = normalisedQuestion(next);
  if (!a || !b) return false;
  if (a === b) return true;
  const wordsA = new Set(a.split(' '));
  const wordsB = new Set(b.split(' '));
  // Too short to judge by overlap ("ok", "yes"): only an exact repeat counts.
  if (wordsA.size < 3 || wordsB.size < 3) return false;
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared += 1;
  return shared / (wordsA.size + wordsB.size - shared) >= ASKED_AGAIN_OVERLAP;
};

/**
 * MESH1: fills the call log's outcome links from what the engine already
 * stores, so the v1 engine is not touched. Hourly:
 * - answered or declined, and the reply's message id: the run's assistant
 *   message (`chatbot_messages.agent_run_id`, handled by `rag` or `declined`);
 * - handed over: a handover message or "needs a person" within 30 minutes;
 * - asked again: the visitor's next message within 10 minutes repeats theirs
 *   (same words, or 80% word overlap; no model call);
 * - thumbs: `chatbot_message_feedback` on the reply.
 * Each lands on the conversation's answering call (the agent step). Daily: rows
 * older than 13 months are deleted. Text is read here to compare, never stored.
 */
@Injectable()
export class ModelCallLinkerService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ModelCallLinkerService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly modelCalls: ModelCallService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', 'model-call-outcomes', () =>
      this.link().then(() => undefined),
    );
    scheduledTaskRegistry.register('daily', 'model-call-log-retention', () =>
      this.modelCalls.purgeExpired().then(() => undefined),
    );
  }

  async link(): Promise<{
    outcomes: number;
    handedOver: number;
    askedAgain: number;
    thumbs: number;
  }> {
    const counts = { outcomes: 0, handedOver: 0, askedAgain: 0, thumbs: 0 };
    counts.outcomes = await this.step('outcomes', () => this.linkOutcomes());
    counts.handedOver = await this.step('handover', () => this.linkHandovers());
    counts.askedAgain = await this.step('asked again', () =>
      this.linkAskedAgain(),
    );
    counts.thumbs = await this.step('thumbs', () => this.linkThumbs());
    // MESH5: the person's language (not in the counts, which keep their shape).
    await this.step('person language', () => this.linkPersonLanguage());
    return counts;
  }

  private async step(name: string, run: () => Promise<number>) {
    try {
      return await run();
    } catch (error) {
      this.logger.warn(
        `model call ${name} link skipped: ${error instanceof Error ? error.name : 'error'}`,
      );
      return 0;
    }
  }

  private async linkOutcomes(): Promise<number> {
    return this.affected(
      await this.dataSource.query(
        `WITH answering AS (
           SELECT DISTINCT ON (run_id) id, run_id
             FROM model_calls
            WHERE job = 'whatsapp-agent-step' AND ok AND run_id IS NOT NULL
              AND occurred_at > now() - make_interval(hours => $1)
            ORDER BY run_id, occurred_at DESC
         ), reply AS (
           SELECT DISTINCT ON (m.agent_run_id) m.agent_run_id::text AS run_id,
                  m.id, m.handled_by
             FROM chatbot_messages m
            WHERE m.role = 'assistant' AND m.agent_run_id IS NOT NULL
              AND m.handled_by IN ('rag', 'declined')
              AND m."createdAt" > now() - make_interval(hours => $1)
            ORDER BY m.agent_run_id, m."createdAt"
         )
         UPDATE model_calls mc
            SET outcome = CASE WHEN reply.handled_by = 'declined'
                               THEN 'declined' ELSE 'answered' END,
                message_id = reply.id
           FROM answering JOIN reply ON reply.run_id = answering.run_id
          WHERE mc.id = answering.id AND mc.outcome IS NULL`,
        [LINK_WINDOW_HOURS],
      ),
    );
  }

  private async linkHandovers(): Promise<number> {
    return this.affected(
      await this.dataSource.query(
        `WITH handovers AS (
           SELECT m.conversation_id, m."createdAt" AS at
             FROM chatbot_messages m
            WHERE m.handled_by = 'handover'
              AND m."createdAt" > now() - make_interval(hours => $1)
           UNION ALL
           SELECT c.id, c.needs_person_since
             FROM chatbot_conversations c
            WHERE c.needs_person_since > now() - make_interval(hours => $1)
         ), answering AS (
           SELECT DISTINCT ON (h.conversation_id, h.at) mc.id
             FROM handovers h
             JOIN model_calls mc ON mc.conversation_id = h.conversation_id
            WHERE mc.job = 'whatsapp-agent-step' AND mc.ok
              AND mc.occurred_at <= h.at
              AND mc.occurred_at > h.at - make_interval(mins => $2)
            ORDER BY h.conversation_id, h.at, mc.occurred_at DESC
         )
         UPDATE model_calls mc SET handed_over = true
           FROM answering
          WHERE mc.id = answering.id AND mc.handed_over IS DISTINCT FROM true`,
        [LINK_WINDOW_HOURS, HANDOVER_WINDOW_MIN],
      ),
    );
  }

  private async linkAskedAgain(): Promise<number> {
    const pairs: Array<{
      conversation_id: string;
      prev_at: Date;
      at: Date;
      prev_text: string;
      text: string;
    }> = await this.dataSource.query(
      `SELECT conversation_id, prev_at, at, prev_text, text FROM (
         SELECT m.conversation_id, m."createdAt" AS at, m.text,
                lag(m.text) OVER w AS prev_text,
                lag(m."createdAt") OVER w AS prev_at
           FROM chatbot_messages m
          WHERE m.role = 'user'
            AND m."createdAt" > now() - make_interval(hours => $1)
         WINDOW w AS (PARTITION BY m.conversation_id ORDER BY m."createdAt")
       ) pairs
       WHERE prev_at IS NOT NULL AND at - prev_at <= make_interval(mins => $2)`,
      [LINK_WINDOW_HOURS, ASKED_AGAIN_WINDOW_MIN],
    );
    let marked = 0;
    for (const pair of pairs) {
      if (!asksAgain(pair.prev_text ?? '', pair.text ?? '')) continue;
      marked += this.affected(
        await this.dataSource.query(
          `UPDATE model_calls SET asked_again = true
            WHERE id = (SELECT id FROM model_calls
                         WHERE conversation_id = $1 AND job = 'whatsapp-agent-step' AND ok
                           AND occurred_at >= $2 AND occurred_at <= $3
                         ORDER BY occurred_at DESC LIMIT 1)
              AND asked_again IS DISTINCT FROM true`,
          [pair.conversation_id, pair.prev_at, pair.at],
        ),
      );
    }
    return marked;
  }

  private async linkThumbs(): Promise<number> {
    return this.affected(
      await this.dataSource.query(
        `UPDATE model_calls mc SET thumbs = f.rating
           FROM chatbot_message_feedback f
          WHERE mc.message_id = f.message_id
            AND mc.thumbs IS DISTINCT FROM f.rating
            AND mc.occurred_at > now() - make_interval(days => $1)`,
        [THUMBS_WINDOW_DAYS],
      ),
    );
  }

  /**
   * MESH5: the person's language on every call of a reply's run, from the person's message that
   * led to the reply (the answering call's `message_id`, linked above). The text is read here and
   * only the code (en, hi, hi-latn) is written; nothing of the message leaves this step.
   */
  private async linkPersonLanguage(): Promise<number> {
    const rows: Array<{ run_id: string; text: string | null }> =
      await this.dataSource.query(
        `SELECT DISTINCT ON (mc.run_id) mc.run_id, u.text
           FROM model_calls mc
           JOIN chatbot_messages a ON a.id = mc.message_id
           JOIN LATERAL (
             SELECT m.text FROM chatbot_messages m
              WHERE m.conversation_id = a.conversation_id AND m.role = 'user'
                AND m."createdAt" <= a."createdAt"
              ORDER BY m."createdAt" DESC LIMIT 1
           ) u ON true
          WHERE mc.person_language IS NULL AND mc.run_id IS NOT NULL
            AND mc.message_id IS NOT NULL
            AND mc.occurred_at > now() - make_interval(hours => $1)
          ORDER BY mc.run_id
          LIMIT 5000`,
        [LINK_WINDOW_HOURS],
      );
    const byLanguage = new Map<string, string[]>();
    for (const row of rows) {
      const language = replyLanguageOf(row.text ?? '');
      byLanguage.set(language, [
        ...(byLanguage.get(language) ?? []),
        row.run_id,
      ]);
    }
    let n = 0;
    for (const [language, runs] of byLanguage) {
      n += this.affected(
        await this.dataSource.query(
          `UPDATE model_calls SET person_language = $1
            WHERE run_id = ANY($2::text[]) AND person_language IS NULL`,
          [language, runs],
        ),
      );
    }
    return n;
  }

  private affected(result: unknown): number {
    return Array.isArray(result) ? Number(result[1] ?? 0) : 0;
  }
}
