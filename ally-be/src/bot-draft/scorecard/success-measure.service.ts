import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { assistantZone } from '../../chatbot/agent-tools/list-tools';
import { ERASED_TEXT } from '../../chatbot/privacy/erased';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { addDays, dayOf, weekStart } from '../checkup/checkup-stats';
import {
  measureOptionsFor,
  type MeasureOptions,
  measureView,
  measureWeek,
  type MeasureWeek,
  sessionsCounted,
  storedMeasure,
  type SuccessMeasure,
  type SuccessMeasureView,
} from './success-measure';

/** `[from, to)` as the bot's own days, for a timestamp column. */
const IN_WEEK = (col: string) =>
  `${col} >= (($2::date)::timestamp AT TIME ZONE $4) AT TIME ZONE 'UTC'
   AND ${col} < (($3::date)::timestamp AT TIME ZONE $4) AT TIME ZONE 'UTC'`;

/**
 * Answered (Good Bots phase 2), for one bot and one week, each conversation counted once:
 * - `conversations`: conversations someone wrote in that week (as the Scorecard counts them), less
 *   those with a crisis reply that week, which count neither way;
 * - `answered`: of those, the ones where it sent at least one answer from its knowledge
 *   (`handled_by = 'rag'`) and sent no decline (`declined`), no hand-over (`handover`) and no team
 *   reply (`human`) that week.
 * Crisis chats count neither way, so the measure never rewards skipping a crisis reply or a
 * hand-over that keeps someone safe [FP-0725, FP-2024].
 * The handled_by values are the ones the daily job counts as `answers`, `declined` and
 * `handed_over` in `chatbot_daily_stats`; those columns count messages per day, so a week's
 * conversations are counted here instead, as `conversationsBetween` does.
 */
const ANSWERED_SQL = `
WITH convs AS (
  SELECT DISTINCT m.conversation_id
    FROM chatbot_messages m JOIN chatbot_conversations c ON c.id = m.conversation_id
   WHERE c.chatbot_id = $1 AND m.direction = 'inbound'
     AND m.text IS DISTINCT FROM '${ERASED_TEXT}'
     AND ${IN_WEEK('m."createdAt"')}
), replies AS (
  SELECT r.conversation_id,
         bool_or(r.handled_by = $5) AS answered,
         bool_or(r.handled_by = ANY($6::text[])) AS missed,
         bool_or(r.handled_by = $7) AS crisis
    FROM chatbot_messages r JOIN convs USING (conversation_id)
   WHERE r.direction = 'outbound'
     AND r.text IS DISTINCT FROM '${ERASED_TEXT}'
     AND ${IN_WEEK('r."createdAt"')}
   GROUP BY r.conversation_id
)
SELECT COUNT(*)::int AS conversations,
       COUNT(*) FILTER (WHERE replies.answered AND NOT replies.missed)::int AS answered
  FROM convs LEFT JOIN replies USING (conversation_id)
 WHERE replies.crisis IS NOT TRUE`;

/**
 * Booked: entries the bot itself created (`created_by.kind = 'agent'`) that week in a list, both
 * still there (a test chat's entries are rolled back, so never counted); and how many of the week's
 * conversations it created one in (through the tool call's run, `tool_runs.run_id`).
 */
const BOOKED_SQL = `
WITH made AS (
  SELECT r.id, r.created_by->>'run_id' AS run_id
    FROM collection_records r JOIN collections l ON l.id = r.collection_id
   WHERE r.chatbot_id = $1 AND r.created_by->>'kind' = 'agent'
     AND r.deleted_at IS NULL AND l.deleted_at IS NULL
     AND ${IN_WEEK('r."createdAt"')}
)
SELECT (SELECT COUNT(*)::int FROM made) AS entries,
       (SELECT COUNT(DISTINCT t.conversation_id)::int
          FROM tool_runs t JOIN made ON made.run_id = t.run_id
         WHERE t.chatbot_id = $1) AS conversations_with_entry`;

/** The week's conversations, each counted once (as `ScorecardService.conversationsBetween`). */
const CONVERSATIONS_SQL = `
SELECT COUNT(DISTINCT m.conversation_id)::int AS n
  FROM chatbot_messages m JOIN chatbot_conversations c ON c.id = m.conversation_id
 WHERE c.chatbot_id = $1 AND m.direction = 'inbound'
   AND m.text IS DISTINCT FROM '${ERASED_TEXT}'
   AND ${IN_WEEK('m."createdAt"')}`;

/**
 * Session finished: the guided sessions started and finished that week, from the anonymous
 * session results (`chatbot_session_results`, counted only with session results on). Its days are
 * UTC dates, so the week's edges can be a few hours off the bot's own days. The rate is finished out
 * of started, a completion rate [FP-2590].
 */
const SESSIONS_SQL = `
SELECT COALESCE(SUM(count) FILTER (WHERE metric = 'started'), 0)::int AS started,
       COALESCE(SUM(count) FILTER (WHERE metric = 'finished'), 0)::int AS finished
  FROM chatbot_session_results
 WHERE chatbot_id = $1 AND day >= $2::date AND day < $3::date`;

interface MeasureBot {
  id: string;
  purpose: string | null;
  settings: unknown;
}

/**
 * Good Bots phase 2: a good bot's success measure, counted for this week and last (Monday to
 * Sunday, in its own time zone, as the Scorecard's weeks are). No access check of its own: the
 * Scorecard and the copilot check before they call it.
 */
@Injectable()
export class SuccessMeasureService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private query = (sql: string, params: unknown[]) =>
    this.dataSource.query(sql, params) as Promise<unknown>;

  /** What one bot may pick, and the measure suggested for it. */
  options(chatbot: MeasureBot): Promise<MeasureOptions> {
    return measureOptionsFor(this.query, chatbot);
  }

  /** The bot's measure (set, else suggested) and its two weeks; null for a bot that isn't there. */
  async forChatbot(
    chatbotId: string,
    now = new Date(),
  ): Promise<SuccessMeasureView | null> {
    // The working copy's purpose first, as the form reads it: before go-live it is newer than the
    // chatbot's own, and once live the two are written together.
    const [bot] = (await this.dataSource.query(
      `SELECT c.id, COALESCE(d.draft_config->>'purpose', c.purpose) AS purpose, c.settings
         FROM chatbots c LEFT JOIN bot_drafts d ON d.chatbot_id = c.id
        WHERE c.id = $1`,
      [chatbotId],
    )) as MeasureBot[];
    if (!bot) return null;
    const set = storedMeasure(bot.settings);
    const options = set ? null : await this.options(bot);
    const measure = set ?? options!.suggested;
    const zone = assistantZone(
      bot.settings as Parameters<typeof assistantZone>[0],
    );
    const today = dayOf(now, zone);
    const thisWeek = weekStart(today);
    const lastWeek = addDays(thisWeek, -7);
    const available = measure !== 'session_finished' || sessionsCounted();
    const empty = measureWeek(0, 0);
    const [current, previous] = available
      ? await Promise.all([
          this.week(measure, bot.id, zone, thisWeek, addDays(today, 1)),
          this.week(measure, bot.id, zone, lastWeek, thisWeek),
        ])
      : [empty, empty];
    return measureView(
      measure,
      { suggested: !set, why: options?.why ?? null, available },
      current,
      previous,
    );
  }

  /** One week, `[from, to)`. */
  private async week(
    measure: SuccessMeasure,
    chatbotId: string,
    zone: string,
    from: string,
    to: string,
  ): Promise<MeasureWeek> {
    switch (measure) {
      case 'answered': {
        const [row] = (await this.dataSource.query(ANSWERED_SQL, [
          chatbotId,
          from,
          to,
          zone,
          WaHandledBy.RAG,
          [WaHandledBy.DECLINED, WaHandledBy.HANDOVER, WaHandledBy.HUMAN],
          WaHandledBy.CRISIS,
        ])) as { conversations: number; answered: number }[];
        return measureWeek(
          Number(row?.answered ?? 0),
          Number(row?.conversations ?? 0),
        );
      }
      case 'booked': {
        const [[booked], [chats]] = (await Promise.all([
          this.dataSource.query(BOOKED_SQL, [chatbotId, from, to, zone]),
          this.dataSource.query(CONVERSATIONS_SQL, [chatbotId, from, to, zone]),
        ])) as [
          { entries: number; conversations_with_entry: number }[],
          { n: number }[],
        ];
        return measureWeek(
          Number(booked?.entries ?? 0),
          Number(chats?.n ?? 0),
          { rateOf: Number(booked?.conversations_with_entry ?? 0) },
        );
      }
      case 'session_finished': {
        const [row] = (await this.dataSource.query(SESSIONS_SQL, [
          chatbotId,
          from,
          to,
        ])) as { started: number; finished: number }[];
        // Under 10 sessions started nothing but that count is shown (the session results' rule).
        return measureWeek(
          Number(row?.finished ?? 0),
          Number(row?.started ?? 0),
          { hideCount: true },
        );
      }
    }
  }
}
