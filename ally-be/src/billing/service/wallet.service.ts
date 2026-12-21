import { replyEstimateMicros } from './reply-estimate';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AI_SETTINGS_COPY } from '../constants/wallet.copy';
import { BUILDER_CURRENCY, formatMoney } from '../util/money-format';
import { costMicros, usdToMicros } from '../util/pricing.util';
import { USAGE_GROUPS, UsageGroup, usageGroupOf } from '../util/usage-groups';
import { CapPeriod, CapSubject } from '../entity/spend-cap.entity';
import { BillingAuditService } from './billing-audit.service';
import {
  ACCOUNT_CAP_TIME_ZONE,
  capPeriodStarts,
  walletEnabled,
} from './spend-caps';
import { UsageEventService } from './usage-event.service';

/**
 * The smallest cap, in dollars. A turn holds `RUN_ESTIMATE_MICROS` ($0.02) before it runs, so a
 * limit below that would refuse every reply; $0.05 leaves room for a few.
 */
export const MIN_CAP_USD = 0.05;

/** The largest cap a builder may set, in dollars: a typo guard, not a policy. */
export const MAX_CAP_USD = 100_000;

/**
 * PLACEHOLDER, awaiting `mesh2/prod-readonly.sql` on production (flagged in the notes and
 * TEXTS-MESH2.md): the conversation ceiling the screen suggests, in dollars. Shown as a hint only;
 * no conversation is ever capped unless its builder sets a ceiling.
 */
export const CONVERSATION_CAP_HINT_USD = 0.5;

/** One capped period as the screen shows it. Amounts in micros; the screen formats them. */
export interface CapView {
  capMicros: number | null;
  usedMicros: number;
  /** The period's first day (yyyy-mm-dd), in the account's or the bot's time zone. */
  periodStart: string | null;
  /** FX20 G1 (M12-13): the next reply would be refused (the bot's month only). */
  atLimit?: boolean;
}

/** MESH4: "per month" is the bot's own pace over this many days. */
export const MONTH_BASIS_DAYS = 30;
/** MESH4: fewer replies than this in those days and a card says so instead of a monthly figure. */
export const MONTH_BASIS_MIN_REPLIES = 20;

/** The tokens one reply uses: every model call it made, summed. */
export interface ReplyTokens {
  inputTokens: number;
  outputTokens: number;
}

/** With no reply on record: one call's worth, as before (the call log's figure wins when there). */
export const DEFAULT_REPLY_TOKENS: ReplyTokens = {
  inputTokens: 3_000,
  outputTokens: 300,
};

/** Replies needed before a bot's own average is used (else every bot's). */
export const REPLY_TOKENS_MIN_RUNS = 5;

/** MESH4: one model's cost for one bot, from the one cost function, with its basis and date. */
export interface CostEstimate {
  perReplyMicros: number | null;
  /** Null when the model has no price or the bot has too few replies to go on. */
  perMonthMicros: number | null;
  basis: { replies: number; days: number; enough: boolean };
  /** yyyy-mm-dd: the price list's date. */
  pricedOn: string;
}

/** Per reply × the bot's replies in the basis days; null with no price or too few replies. */
export const perMonth = (
  perReplyMicros: number | null,
  replies: number,
): number | null =>
  perReplyMicros === null || replies < MONTH_BASIS_MIN_REPLIES
    ? null
    : Math.round(perReplyMicros * replies);

export interface UsageReport {
  currency: typeof BUILDER_CURRENCY;
  from: string;
  to: string;
  totalMicros: number;
  /** Of the total, what the builder's own OpenRouter key paid (not drawn from credits). */
  ownKeyMicros: number;
  byGroup: Array<{ group: UsageGroup; micros: number }>;
  byBot: Array<{
    chatbotId: string | null;
    name: string | null;
    micros: number;
  }>;
  byDay: Array<{ day: string; micros: number }>;
  /** "What is burning my budget?": the biggest bot, and its biggest group, this period. */
  biggest: {
    chatbotId: string | null;
    name: string | null;
    group: UsageGroup;
    micros: number;
  } | null;
}

const n = (value: unknown): number => Number(value ?? 0) || 0;

/**
 * MESH2: the builder's caps and usage. Reads `spend_caps` and `cap_spend` (written by the ledger
 * in `reserve()` and on every charge) and `usage_events` for the report: the ledger is what was
 * charged, and each model call's row shares its id with the call log.
 *
 * What a builder spent = the charge on Ally credits, or the cost on their own key, the same sum
 * the caps count. Ally-paid work never shows.
 */
@Injectable()
export class WalletService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly usageEvents: UsageEventService,
    @Optional() private readonly audit?: BillingAuditService,
  ) {}

  enabled(): boolean {
    return walletEnabled();
  }

  // ── caps ─────────────────────────────────────────────────────────────

  async accountCaps(
    accountId: string,
    now = new Date(),
  ): Promise<{ month: CapView; quarter: CapView; timeZone: string }> {
    const starts = capPeriodStarts(now, ACCOUNT_CAP_TIME_ZONE);
    const caps = await this.capsOf('account', accountId);
    const [month, quarter] = await Promise.all([
      this.used('account', accountId, 'month', starts.month),
      this.used('account', accountId, 'quarter', starts.quarter),
    ]);
    return {
      month: {
        capMicros: caps.month ?? null,
        usedMicros: month,
        periodStart: starts.month,
      },
      quarter: {
        capMicros: caps.quarter ?? null,
        usedMicros: quarter,
        periodStart: starts.quarter,
      },
      timeZone: ACCOUNT_CAP_TIME_ZONE,
    };
  }

  /** FX20 G1: what live runs hold against one cap counter now. */
  private async heldOn(
    subject: string,
    id: string,
    period: string,
    start: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT reserved_micros FROM cap_spend
        WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4`,
      [subject, id, period, start],
    );
    return Number(row?.reserved_micros ?? 0);
  }

  async botCaps(
    chatbotId: string,
    now = new Date(),
  ): Promise<{
    month: CapView;
    conversation: { capMicros: number | null; hintMicros: number };
    timeZone: string | null;
  }> {
    const [bot] = await this.dataSource.query(
      `SELECT settings->>'timeZone' AS zone FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const zone: string | null = bot?.zone ?? null;
    const start = capPeriodStarts(now, zone).month;
    const caps = await this.capsOf('bot', chatbotId);
    const used = await this.used('bot', chatbotId, 'month', start);
    const cap = caps.month ?? null;
    return {
      month: {
        capMicros: cap,
        usedMicros: used,
        periodStart: start,
        // FX20 G1 (M12-13): paused when the next reply would be refused, by the limit check's own
        // rule (spent and held, plus one reply's hold), not only once spent reaches the limit.
        atLimit:
          cap !== null &&
          used +
            (await this.heldOn('bot', chatbotId, 'month', start)) +
            (await replyEstimateMicros(this.dataSource, chatbotId)) >
            cap,
      },
      conversation: {
        capMicros: caps.conversation ?? null,
        hintMicros: usdToMicros(CONVERSATION_CAP_HINT_USD),
      },
      timeZone: zone,
    };
  }

  /**
   * Sets or clears one cap (null clears). Code decides every cap: this is the only writer, and it
   * takes the builder's exact number from the screen or an approved copilot card.
   */
  async setCap(
    subject: CapSubject,
    subjectId: string,
    period: CapPeriod,
    usd: number | null,
    userId: number,
    options: { acceptBelowSpend?: boolean } = {},
  ): Promise<void> {
    const allowed =
      subject === 'account'
        ? period === 'month' || period === 'quarter'
        : period === 'month' || period === 'conversation';
    if (!allowed) throw new BadRequestException('That limit does not exist.');
    const refused = capRefusal(usd);
    if (refused) throw new BadRequestException(refused);
    // FX17 A4 (T17-5): a limit at or below what this period has already spent stops the bots at
    // once. The builder is asked first; the server refuses until they say yes.
    if (
      usd !== null &&
      period !== 'conversation' &&
      !options.acceptBelowSpend
    ) {
      const spent =
        subject === 'account'
          ? (await this.accountCaps(subjectId))[period].usedMicros
          : period === 'month'
            ? (await this.botCaps(subjectId)).month.usedMicros
            : undefined;
      if (spent !== undefined && usdToMicros(usd) <= spent) {
        throw new ConflictException({
          errorCode: 'limit_below_spend',
          message: AI_SETTINGS_COPY.limitBelowSpend(
            subject,
            period,
            formatMoney(spent),
            formatMoney(usdToMicros(usd)),
          ),
          details: {
            belowSpend: true,
            spentMicros: spent,
            capMicros: usdToMicros(usd),
          },
        });
      }
    }
    const before = (await this.capsOf(subject, subjectId))[period] ?? null;
    if (usd === null) {
      await this.dataSource.query(
        `DELETE FROM spend_caps WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3`,
        [subject, subjectId, period],
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO spend_caps (subject_type, subject_id, period_kind, cap_micros, set_by, set_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (subject_type, subject_id, period_kind) DO UPDATE
           SET cap_micros = EXCLUDED.cap_micros, set_by = EXCLUDED.set_by, set_at = now()`,
        [subject, subjectId, period, usdToMicros(usd), userId],
      );
    }
    await this.audit?.record({
      subjectType: subject === 'account' ? 'account' : 'chatbot',
      subjectId,
      action: `cap_${period}`,
      before: { capMicros: before },
      after: { capMicros: usd === null ? null : usdToMicros(usd) },
      note:
        usd === null
          ? `Builder cleared the ${period} limit`
          : `Builder set the ${period} limit`,
      actorUserId: userId,
    });
  }

  private async capsOf(
    subject: CapSubject,
    subjectId: string,
  ): Promise<Partial<Record<CapPeriod, number>>> {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT period_kind, cap_micros FROM spend_caps WHERE subject_type = $1 AND subject_id = $2`,
      [subject, subjectId],
    );
    const caps: Partial<Record<CapPeriod, number>> = {};
    for (const row of rows)
      caps[row.period_kind as CapPeriod] = n(row.cap_micros);
    return caps;
  }

  private async used(
    subject: 'account' | 'bot',
    subjectId: string,
    period: 'month' | 'quarter',
    start: string,
  ): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT spent_micros FROM cap_spend
        WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4`,
      [subject, subjectId, period, start],
    );
    return n(row?.spent_micros);
  }

  // ── price per reply ──────────────────────────────────────────────────

  /**
   * What one typical reply costs on a model (OpenRouter id), from Ally's price list: 3,000 tokens
   * in and 300 out (a default; see the notes). Null when the model has no price yet.
   */
  async pricePerReplyMicros(
    openRouterModel: string,
    at = new Date(),
    tokens: ReplyTokens = DEFAULT_REPLY_TOKENS,
  ): Promise<number | null> {
    const slash = openRouterModel.indexOf('/');
    if (slash <= 0) return null;
    const vendor = openRouterModel.slice(0, slash);
    const model = openRouterModel.slice(slash + 1);
    const priced = await this.usageEvents.priceFor(
      vendor === 'google' ? 'gemini' : vendor,
      model,
      at,
    );
    return costMicros(tokens, priced?.price ?? null);
  }

  /**
   * What one reply really uses: the tokens of every model call a reply made (agent steps, crisis
   * checks, translation, memory), averaged over this bot's replies in the last 30 days, or every
   * bot's when this one has too few. Never a test bench call, never the Copilot or setup. Null
   * when nothing is on record. A reply is several calls, so one call's tokens priced it ~6x low.
   */
  async replyTokens(
    chatbotId: string,
    at = new Date(),
  ): Promise<ReplyTokens | null> {
    const averaged = async (bot: string | null) => {
      const [row] = await this.dataSource.query(
        `SELECT count(*)::int AS runs, avg(i)::float AS input, avg(o)::float AS output
           FROM (SELECT sum(input_tokens) AS i, sum(output_tokens) AS o
                   FROM model_calls
                  WHERE bench_run_id IS NULL AND run_id IS NOT NULL AND kind = 'completion'
                    AND ($1::uuid IS NULL OR chatbot_id = $1::uuid)
                    AND job NOT LIKE 'assistant-copilot%' AND job NOT LIKE 'onboarding%'
                    AND occurred_at > $2::timestamptz - make_interval(days => $3)
                  GROUP BY run_id) r`,
        [bot, at.toISOString(), MONTH_BASIS_DAYS],
      );
      return n(row?.runs) >= REPLY_TOKENS_MIN_RUNS
        ? {
            inputTokens: Math.round(Number(row.input) || 0),
            outputTokens: Math.round(Number(row.output) || 0),
          }
        : null;
    };
    try {
      return (await averaged(chatbotId)) ?? (await averaged(null));
    } catch {
      return null;
    }
  }

  /**
   * MESH4: the one cost function's answer for a bot on a model: per reply (as above) and per month
   * at the bot's own pace, with its basis and date, so a card can say "based on N replies in the
   * last 30 days". Pass `replies` to price several models on one count.
   */
  async costEstimate(
    openRouterModel: string | null,
    chatbotId: string,
    options: { replies?: number; at?: Date } = {},
  ): Promise<CostEstimate> {
    const at = options.at ?? new Date();
    const replies =
      options.replies ?? (await this.repliesLastDays(chatbotId, at));
    const tokens = openRouterModel
      ? ((await this.replyTokens(chatbotId, at)) ?? DEFAULT_REPLY_TOKENS)
      : DEFAULT_REPLY_TOKENS;
    const perReply = openRouterModel
      ? await this.pricePerReplyMicros(openRouterModel, at, tokens).catch(
          () => null,
        )
      : null;
    return {
      perReplyMicros: perReply,
      perMonthMicros: perMonth(perReply, replies),
      basis: {
        replies,
        days: MONTH_BASIS_DAYS,
        enough: replies >= MONTH_BASIS_MIN_REPLIES,
      },
      pricedOn: at.toISOString().slice(0, 10),
    };
  }

  /** The bot's replies to people in the last 30 days (test chats are never stored here). */
  async repliesLastDays(chatbotId: string, at = new Date()): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS n
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE c.chatbot_id = $1 AND m.role = 'assistant'
          AND m."createdAt" > $2::timestamptz - make_interval(days => $3)`,
      [chatbotId, at.toISOString(), MONTH_BASIS_DAYS],
    );
    return n(row?.n);
  }

  // ── usage report ─────────────────────────────────────────────────────

  /**
   * Spend by bot, group and day for one account, from the ledger. `from` and `to` are dates
   * (yyyy-mm-dd, inclusive) in the account's time zone; the default is this month so far.
   */
  async usageReport(
    accountId: string,
    range: { from?: string; to?: string } = {},
    now = new Date(),
  ): Promise<UsageReport> {
    const from =
      range.from ?? capPeriodStarts(now, ACCOUNT_CAP_TIME_ZONE).month;
    const to =
      range.to ??
      new Intl.DateTimeFormat('en-CA', {
        timeZone: ACCOUNT_CAP_TIME_ZONE,
      }).format(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      throw new BadRequestException('Dates must look like 2026-12-01.');
    }
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT e."chatbotId" AS chatbot_id, c.name, e.kind, e.task,
              to_char((e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day,
              sum(CASE WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0)
                       ELSE coalesce(e."chargedMicros", e."costMicros", 0) END) AS micros,
              sum(CASE WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0) ELSE 0 END) AS own
         FROM usage_events e
         LEFT JOIN chatbots c ON c.id = e."chatbotId"
        WHERE e."payerAccountId" = $1
          AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date
        GROUP BY 1, 2, 3, 4, 5`,
      [accountId, ACCOUNT_CAP_TIME_ZONE, from, to],
    );
    const byGroup = new Map<UsageGroup, number>();
    const byBot = new Map<string, { name: string | null; micros: number }>();
    const byDay = new Map<string, number>();
    const byBotGroup = new Map<string, number>();
    let total = 0;
    let own = 0;
    for (const row of rows) {
      const group = usageGroupOf(
        String(row.kind),
        (row.task as string) ?? null,
      );
      if (!group) continue;
      const micros = n(row.micros);
      const bot = (row.chatbot_id as string | null) ?? '';
      total += micros;
      own += n(row.own);
      byGroup.set(group, (byGroup.get(group) ?? 0) + micros);
      const entry = byBot.get(bot) ?? {
        name: (row.name as string | null) ?? null,
        micros: 0,
      };
      entry.micros += micros;
      byBot.set(bot, entry);
      byDay.set(String(row.day), (byDay.get(String(row.day)) ?? 0) + micros);
      const key = `${bot}|${group}`;
      byBotGroup.set(key, (byBotGroup.get(key) ?? 0) + micros);
    }
    const bots = [...byBot.entries()]
      .map(([id, v]) => ({
        chatbotId: id || null,
        name: v.name,
        micros: v.micros,
      }))
      .sort((a, b) => b.micros - a.micros);
    let biggest: UsageReport['biggest'] = null;
    const top = bots[0];
    if (top && top.micros > 0) {
      let best: { group: UsageGroup; micros: number } | null = null;
      for (const group of USAGE_GROUPS) {
        const micros = byBotGroup.get(`${top.chatbotId ?? ''}|${group}`) ?? 0;
        if (micros > 0 && (!best || micros > best.micros))
          best = { group, micros };
      }
      if (best) {
        biggest = {
          chatbotId: top.chatbotId,
          name: top.name,
          group: best.group,
          micros: best.micros,
        };
      }
    }
    return {
      currency: BUILDER_CURRENCY,
      from,
      to,
      totalMicros: total,
      ownKeyMicros: own,
      byGroup: USAGE_GROUPS.filter((g) => byGroup.has(g))
        .map((group) => ({ group, micros: byGroup.get(group)! }))
        .sort((a, b) => b.micros - a.micros),
      byBot: bots,
      byDay: [...byDay.entries()]
        .map(([day, micros]) => ({ day, micros }))
        .sort((a, b) => a.day.localeCompare(b.day)),
      biggest,
    };
  }

  /** One bot's usage this month (its own time zone), by group: the bot's card. */
  async botUsage(
    chatbotId: string,
    now = new Date(),
  ): Promise<{
    periodStart: string;
    totalMicros: number;
    byGroup: Array<{ group: UsageGroup; micros: number }>;
  }> {
    const [bot] = await this.dataSource.query(
      `SELECT settings->>'timeZone' AS zone FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const zone: string = bot?.zone || ACCOUNT_CAP_TIME_ZONE;
    const start = capPeriodStarts(now, zone).month;
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT e.kind, e.task,
              sum(CASE WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0)
                       ELSE coalesce(e."chargedMicros", e."costMicros", 0) END) AS micros
         FROM usage_events e
        WHERE e."chatbotId" = $1
          AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE
               (SELECT coalesce((SELECT name FROM pg_timezone_names WHERE name = $2), $3))
              )::date >= $4::date
        GROUP BY 1, 2`,
      [chatbotId, zone, ACCOUNT_CAP_TIME_ZONE, start],
    );
    const byGroup = new Map<UsageGroup, number>();
    let total = 0;
    for (const row of rows) {
      const group = usageGroupOf(
        String(row.kind),
        (row.task as string) ?? null,
      );
      if (!group) continue;
      total += n(row.micros);
      byGroup.set(group, (byGroup.get(group) ?? 0) + n(row.micros));
    }
    return {
      periodStart: start,
      totalMicros: total,
      byGroup: [...byGroup.entries()]
        .map(([group, micros]) => ({ group, micros }))
        .sort((a, b) => b.micros - a.micros),
    };
  }
}

/**
 * FX20 TR-11: why a limit can't be set, or null. One rule for the screen, the Copilot's card and
 * Confirm: before, only Confirm checked, so a card could offer $0.03 and then fail.
 */
export function capRefusal(usd: number | null): string | null {
  if (usd === null) return null;
  if (!Number.isFinite(usd) || usd <= 0) return AI_SETTINGS_COPY.capAboveZero;
  if (usd < MIN_CAP_USD) {
    return AI_SETTINGS_COPY.capTooLow(
      `${BUILDER_CURRENCY.symbol}${MIN_CAP_USD.toFixed(2)}`,
    );
  }
  if (usd > MAX_CAP_USD) {
    return AI_SETTINGS_COPY.capTooHigh(
      `${BUILDER_CURRENCY.symbol}${MAX_CAP_USD.toLocaleString('en-US')}`,
    );
  }
  return null;
}
