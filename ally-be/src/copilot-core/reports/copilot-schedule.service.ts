import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { hostname } from 'os';
import { DataSource } from 'typeorm';
import { AssistantCopilotRole } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from 'src/assistant-copilot/repository/assistant-copilot.repository';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import { CrossBotScopeService } from '../across/cross-bot-scope';
import { openLink } from '../across/open-links';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';
import { NeedsYouService, needsYouLines } from './needs-you';
import { REPORT_FIGURES, allQuiet, reportFigures } from './report-figures';
import {
  type ReportWhat,
  type ScheduleWhen,
  type WatchCondition,
  conditionText,
  dayText,
  nextDue,
  whatBare,
} from './report-schedule';
import { type WatchReads, type WatchState, checkWatch } from './watch-check';

/** One stored schedule or watch (`copilot_schedules`). */
export interface ScheduleRow extends ScheduleWhen {
  id: string;
  chatbotId: string;
  sessionId: string;
  userId: number;
  kind: 'report' | 'watch';
  what: string;
  watch: WatchCondition | null;
  enabled: boolean;
  once: boolean;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastSeen: WatchState | null;
  createdAt: Date;
}

/** How many reports and watches one person may keep on one bot. */
export const SCHEDULES_PER_THREAD = 10;
/** What a report covers when it has no last run: its own period. */
const PERIOD_MS: Record<string, number> = {
  daily: 86_400_000,
  weekly: 7 * 86_400_000,
  monthly: 30 * 86_400_000,
};
const LANGUAGES = new Set(['en', 'hi', 'hinglish', 'mr']);

/**
 * AF3-R: reports and watches, posted into the builder's own Copilot thread only: never to a
 * visitor, never on a channel, never by email. Crisis alerting is untouched (reports only mention
 * it). Built on the debrief scheduler's pattern: a minute tick reads the stored schedules, each
 * run takes a Postgres advisory lock on its own connection, re-reads the row under it, moves
 * `nextRunAt` on before running, and records the run. `UNIQUE (scheduleId, dueAt)` on the runs
 * table means a second backend can never run the same due time, even past the lock.
 */
@Injectable()
export class CopilotScheduleService implements WatchReads {
  private readonly logger = new Logger(CopilotScheduleService.name);
  /** Advisory-lock namespace: debrief is 4920, the task runner 4919. */
  static readonly LOCK_NAMESPACE = 4921;
  private readonly runner = `${hostname()}:${process.pid}`.slice(0, 64);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly scopes: CrossBotScopeService,
    private readonly needs: NeedsYouService,
    @Optional() private readonly lists?: ListRecordsService,
  ) {}

  // ── store ───────────────────────────────────────────────────────────

  async list(chatbotId: string, userId: number): Promise<ScheduleRow[]> {
    return this.db.query(
      `SELECT * FROM copilot_schedules
        WHERE "chatbotId" = $1 AND "userId" = $2 AND enabled
        ORDER BY "createdAt"`,
      [chatbotId, userId],
    );
  }

  async get(id: string): Promise<ScheduleRow | null> {
    const [row] = await this.db.query(
      `SELECT * FROM copilot_schedules WHERE id = $1`,
      [id],
    );
    return row ?? null;
  }

  /** A new report or watch, from an accepted card. Its first run is the next due time. */
  async create(input: {
    chatbotId: string;
    userId: number;
    kind: 'report' | 'watch';
    what: string;
    watch: WatchCondition | null;
    when: ScheduleWhen;
    once: boolean;
    now?: Date;
  }): Promise<ScheduleRow> {
    const session = await this.sessions.ensure(input.chatbotId, input.userId);
    const next = nextDue(input.when, input.now ?? new Date());
    const [row] = await this.db.query(
      `INSERT INTO copilot_schedules
         ("chatbotId", "sessionId", "userId", kind, what, watch, frequency, "time", weekday,
          "monthDay", once, "nextRunAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        input.chatbotId,
        session.id,
        input.userId,
        input.kind,
        input.what,
        input.watch ? JSON.stringify(input.watch) : null,
        input.when.frequency,
        input.when.time,
        input.when.weekday,
        input.when.monthDay,
        input.once,
        next,
      ],
    );
    return row;
  }

  /** Stop one: nothing more is posted (SC-8 / WT-5). Only its owner may. */
  async stop(id: string, userId: number): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE copilot_schedules
          SET enabled = false, "nextRunAt" = NULL, "stoppedAt" = now(), "updatedAt" = now()
        WHERE id = $1 AND "userId" = $2 AND enabled
        RETURNING id`,
      [id, userId],
    );
    return (Array.isArray(rows[0]) ? rows[0] : rows).length > 0;
  }

  // ── runs ────────────────────────────────────────────────────────────

  @Cron('0 * * * * *')
  async tick(now = new Date()): Promise<void> {
    let due: { id: string }[] = [];
    try {
      due = await this.db.query(
        `SELECT id FROM copilot_schedules
          WHERE enabled AND "nextRunAt" IS NOT NULL AND "nextRunAt" <= $1
          ORDER BY "nextRunAt" LIMIT 50`,
        [now],
      );
    } catch (error) {
      // Before the migration has run (a stack on an older database): nothing is due.
      this.logger.debug(
        `[COPILOT_SCHEDULE] tick skipped: ${(error as Error).message}`,
      );
      return;
    }
    for (const { id } of due) await this.runOne(id, now);
  }

  /** One due run, once: under its lock, re-read, recorded, then posted. */
  async runOne(
    id: string,
    now = new Date(),
  ): Promise<'ran' | 'busy' | 'not_due'> {
    const runner = this.db.createQueryRunner();
    await runner.connect();
    const lock = [CopilotScheduleService.LOCK_NAMESPACE, hashKey(id)];
    try {
      const [{ locked }] = await runner.query(
        'SELECT pg_try_advisory_lock($1, $2) AS locked',
        lock,
      );
      if (!locked) return 'busy';
      try {
        const [row]: ScheduleRow[] = await runner.query(
          `SELECT * FROM copilot_schedules WHERE id = $1`,
          [id],
        );
        if (!row?.enabled || !row.nextRunAt || new Date(row.nextRunAt) > now)
          return 'not_due';
        const dueAt = new Date(row.nextRunAt);
        const inserted = await runner.query(
          `INSERT INTO copilot_schedule_runs ("scheduleId", "dueAt", runner)
           VALUES ($1, $2, $3)
           ON CONFLICT ("scheduleId", "dueAt") DO NOTHING RETURNING id`,
          [id, dueAt, this.runner],
        );
        const runId = (Array.isArray(inserted[0]) ? inserted[0] : inserted)[0]
          ?.id;
        if (!runId) return 'not_due';
        // Move on before running: a slow or failed run never runs twice.
        await runner.query(
          `UPDATE copilot_schedules SET "lastRunAt" = $2, "nextRunAt" = $3, "updatedAt" = now()
            WHERE id = $1`,
          [id, now, nextDue(row, now)],
        );
        await this.execute(row, runId, now);
        return 'ran';
      } finally {
        await runner
          .query('SELECT pg_advisory_unlock($1, $2)', lock)
          .catch(() => undefined);
      }
    } finally {
      await runner.release();
    }
  }

  /** Run as the schedule's owner: their scope now, their "not looked at yet". */
  private async execute(
    row: ScheduleRow,
    runId: string,
    now: Date,
  ): Promise<void> {
    const finish = (
      outcome: string,
      extra: { messageId?: string; numbers?: unknown; error?: string } = {},
    ) =>
      this.db.query(
        `UPDATE copilot_schedule_runs
            SET "finishedAt" = now(), outcome = $2, "messageId" = $3, numbers = $4, error = $5
          WHERE id = $1`,
        [
          runId,
          outcome,
          extra.messageId ?? null,
          extra.numbers === undefined ? null : JSON.stringify(extra.numbers),
          extra.error ?? null,
        ],
      );
    try {
      await ExecutionManager.runWithContext(
        async () => {
          const [user] = await this.db.query(
            `SELECT tenant_id FROM users WHERE id = $1`,
            [row.userId],
          );
          ExecutionManager.setAuthContext(
            String(row.userId),
            user?.tenant_id ?? '',
          );
          const scope = await this.scopes.scope(row.userId, row.chatbotId);
          if (!scope.bots.length) {
            // They no longer may read this bot: stop, and post nothing.
            await this.stop(row.id, row.userId);
            await finish('failed', { error: 'no_access' });
            return;
          }
          const lang = await this.languageOf(row);
          if (row.kind === 'watch') {
            const posted = await this.runWatch(row, scope.bots, lang, now);
            await finish(
              posted ? 'fired' : 'quiet',
              posted ? { messageId: posted } : {},
            );
            return;
          }
          const report = await this.runReport(row, scope.bots, lang, now);
          await finish(report.quiet ? 'nothing' : 'posted', {
            messageId: report.messageId,
            numbers: report.numbers,
          });
        },
        { path: '/internal/copilot-schedule' },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[COPILOT_SCHEDULE] ${row.id} failed: ${message.slice(0, 200)}`,
      );
      await finish('failed', { error: message.slice(0, 500) }).catch(
        () => undefined,
      );
    }
  }

  /** SC-5, each bot's figures for the period (a table with Open links), then "Needs you". */
  private async runReport(
    row: ScheduleRow,
    bots: {
      id: string;
      name: string;
      status: string;
      home: boolean;
      usage: boolean;
    }[],
    lang: CopilotTextLanguage,
    now: Date,
  ): Promise<{ messageId: string; quiet: boolean; numbers: unknown }> {
    const what = row.what as ReportWhat;
    const from = row.lastRunAt
      ? new Date(row.lastRunAt)
      : new Date(
          now.getTime() - (PERIOD_MS[row.frequency] ?? PERIOD_MS.weekly),
        );
    const figures =
      what === 'needs_you'
        ? new Map()
        : await reportFigures(
            this.db,
            bots.map((b) => b.id),
            from,
            now,
          );
    const items = await this.needs.items(bots as never, row.userId, now);
    const quiet = (what === 'needs_you' || allQuiet(figures)) && !items.length;
    const lines: string[] = [
      copilotText('SC-5', lang, {
        what: whatBare(what, lang),
        from: dayText(from),
        to: dayText(now),
      }),
    ];
    const analyses: Record<string, unknown>[] = [];
    if (quiet) lines.push(copilotText('SC-10', lang));
    else {
      if (figures.size) {
        analyses.push({
          kind: 'table',
          name: 'your_bots',
          title: 'your_bots',
          columns: ['bot', ...REPORT_FIGURES],
          rows: bots.map((b) => [
            b.name,
            ...REPORT_FIGURES.map((f) => figures.get(b.id)?.[f] ?? 0),
          ]),
          total_rows: bots.length,
          opens: bots.map((b) => ({
            bot: b.name,
            open: openLink(b.id, 'overview'),
          })),
        });
      }
      const needs = needsYouLines(items, lang);
      lines.push(...needs.map((l) => l.text));
      const opens = needs
        .filter((l) => l.open)
        .map((l) => ({ bot: l.bot!, open: l.open! }));
      if (opens.length)
        analyses.push({
          kind: 'table',
          name: 'needs_you',
          title: 'needs_you',
          columns: ['bot', 'needs_you'],
          rows: needs.filter((l) => l.open).map((l) => [l.bot, l.text]),
          total_rows: opens.length,
          opens,
        });
    }
    const message = await this.messages.appendMessage(row.sessionId, {
      role: AssistantCopilotRole.ASSISTANT,
      content: lines.join('\n'),
      metadata: {
        core: 'af3-r',
        language: lang,
        scheduled: { id: row.id, kind: 'report', what },
        ...(analyses.length ? { analyses } : {}),
      },
      createdBy: null,
      threadUserId: row.userId,
    });
    const numbers = Object.fromEntries(
      bots.map((b) => [b.id, figures.get(b.id) ?? null]),
    );
    return {
      messageId: message.id,
      quiet,
      numbers: { figures: numbers, needsYou: items.length },
    };
  }

  /** WT-2 when the condition turned true; WT-3's promise kept by switching a `once` watch off. */
  private async runWatch(
    row: ScheduleRow,
    bots: { id: string; name: string }[],
    lang: CopilotTextLanguage,
    now: Date,
  ): Promise<string | null> {
    const c = row.watch!;
    const bot = c.bot ? bots.find((b) => b.id === c.bot) : bots[0];
    if (c.bot && !bot) {
      // The bot it watched left their scope: stop.
      await this.stop(row.id, row.userId);
      return null;
    }
    const result = await checkWatch(c, this, row.userId, row.lastSeen);
    await this.db.query(
      `UPDATE copilot_schedules SET "lastSeen" = $2, "updatedAt" = now() WHERE id = $1`,
      [row.id, JSON.stringify(result.state)],
    );
    if (!result.fired) return null;
    const time = now.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
    const message = await this.messages.appendMessage(row.sessionId, {
      role: AssistantCopilotRole.ASSISTANT,
      content: copilotText('WT-2', lang, {
        bot: bot?.name ?? '',
        condition: conditionText(c, lang),
        time,
      }),
      metadata: {
        core: 'af3-r',
        language: lang,
        scheduled: { id: row.id, kind: 'watch' },
        ...(bot
          ? {
              // The panel's analysis card: one row, with its Open.
              analyses: [
                {
                  kind: 'table',
                  name: 'watch',
                  title: 'watch',
                  columns: ['bot', 'watch'],
                  rows: [[bot.name, conditionText(c, lang)]],
                  total_rows: 1,
                  opens: [
                    {
                      bot: bot.name,
                      open: openLink(
                        bot.id,
                        c.kind === 'event_full' || c.kind === 'list_entry'
                          ? 'lists'
                          : 'conversations',
                      ),
                    },
                  ],
                },
              ],
            }
          : {}),
      },
      createdBy: null,
      threadUserId: row.userId,
    });
    if (row.once) await this.stop(row.id, row.userId);
    return message.id;
  }

  /** The language of the person's last turn in this thread. */
  private async languageOf(row: ScheduleRow): Promise<CopilotTextLanguage> {
    const [last] = await this.db.query(
      `SELECT metadata->>'language' AS language FROM assistant_copilot_messages
        WHERE "sessionId" = $1 AND "threadUserId" = $2 AND metadata ? 'language'
        ORDER BY seq DESC LIMIT 1`,
      [row.sessionId, row.userId],
    );
    return (
      LANGUAGES.has(last?.language) ? last.language : 'en'
    ) as CopilotTextLanguage;
  }

  // ── watch reads (the screens' filters) ─────────────────────────────

  async waitingOver(botId: string, minutes: number): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*) AS n FROM chatbot_conversations c
        WHERE c.chatbot_id = $1 AND c.needs_person_since IS NOT NULL
          AND c.handled_by_user_id IS NULL
          AND c.needs_person_since < now() - make_interval(mins => $2)`,
      [botId, minutes],
    );
    return Number(row?.n ?? 0);
  }

  async safetyUntakenFor(botId: string, minutes: number): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*) AS n FROM chatbot_conversations c
        WHERE c.chatbot_id = $1 AND c.safety_first_at IS NOT NULL AND c.safety_taken_at IS NULL
          AND c.safety_first_at < now() - make_interval(mins => $2)
          AND c.safety_first_at > now() - interval '30 days'`,
      [botId, minutes],
    );
    return Number(row?.n ?? 0);
  }

  async eventSeats(
    botId: string,
    eventId: string,
  ): Promise<{ booked: number; max: number } | null> {
    if (!this.lists) return null;
    const got = await this.lists.bookedOf(botId, 'events', [eventId]);
    const seats = got.get(eventId);
    return seats?.capacity ? { booked: seats.booked, max: seats.max } : null;
  }

  async listCount(
    botId: string,
    listKey: string,
    userId: number,
  ): Promise<number | null> {
    if (!this.lists) return null;
    try {
      const got = await this.lists.query(
        botId,
        listKey,
        { kind: 'user', userId },
        { limit: 1 },
      );
      return got.total;
    } catch {
      return null;
    }
  }
}

/** A schedule's id as the lock's second key (a signed 32-bit int). */
export function hashKey(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++)
    h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return h;
}
