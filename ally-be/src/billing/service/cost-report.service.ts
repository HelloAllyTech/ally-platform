import { FAILED_CALL_SQL } from 'src/llm/router/model-call-sql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ROUTER_TABLE } from 'src/llm/router/router-table.constants';
import { UsageChannel, UsageKind } from '../enum/billing.enum';
import { microsToUsd } from '../util/pricing.util';

export type CostDimension =
  | 'publisher'
  | 'assistant'
  | 'kind'
  | 'model'
  | 'channel';

export interface Period {
  from: Date;
  to: Date;
}

const CUSTOMER_CHANNELS = [
  UsageChannel.BOT_PAGE,
  UsageChannel.BUBBLE,
  UsageChannel.WHATSAPP,
];

const DAY_MS = 86_400_000;

/** MESH1: how the Good Bots model-call log can be split. */
export const MODEL_CALL_DIMENSIONS = [
  'job',
  'model',
  'provider',
  'privacy',
  'route',
] as const;
export type ModelCallDimension = (typeof MODEL_CALL_DIMENSIONS)[number];

/**
 * MESH1: Good Bots jobs that run inside ally-be. They write `llm_usage` with their AI task
 * registry id and no run or kind, so they used to land in "Other Ally products".
 */
const IN_PROCESS_GOOD_BOTS_JOBS = ROUTER_TABLE.filter(
  (job) => job.runtime === 'ally-be',
).map((job) => job.id);

/** Start of today, this week (Monday) and this month, in UTC. */
export function periodStarts(now = new Date()) {
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const weekday = (day.getUTCDay() + 6) % 7;
  const week = new Date(day.getTime() - weekday * DAY_MS);
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { day, week, month };
}

export function parsePeriod(from?: string, to?: string): Period {
  const { month } = periodStarts();
  const start = from ? new Date(from) : month;
  const end = to ? new Date(to) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new BadRequestException('Use dates like 2026-11-01.');
  }
  if (end <= start)
    throw new BadRequestException('The end must be after the start.');
  if (end.getTime() - start.getTime() > 400 * DAY_MS) {
    throw new BadRequestException('Pick a period of at most 400 days.');
  }
  return { from: start, to: end };
}

/**
 * Ally admin → Costs (CR1 Part A). Super admins only. Dollars appear here and nowhere a customer
 * or owner can see. Everything is read from `usage_events`; "Other Ally products" (Learn, Debrief,
 * helpline…) are estimated from `llm_usage` at today's prices.
 */
@Injectable()
export class CostReportService {
  constructor(private readonly dataSource: DataSource) {}

  async overview(now = new Date()) {
    const { day, week, month } = periodStarts(now);
    const [totals] = await this.dataSource.query(
      `SELECT
         coalesce(sum("costMicros") FILTER (WHERE "createdAt" >= $1), 0) AS today,
         coalesce(sum("costMicros") FILTER (WHERE "createdAt" >= $2), 0) AS week,
         coalesce(sum("costMicros") FILTER (WHERE "createdAt" >= $3), 0) AS month,
         coalesce(sum("costMicros") FILTER (WHERE "createdAt" >= $3 AND kind = 'whatsapp'), 0) AS whatsapp,
         count(*) FILTER (WHERE "createdAt" >= $3 AND "costMicros" IS NULL) AS unpriced
       FROM usage_events WHERE "createdAt" >= least($1, $2, $3)`,
      [day, week, month],
    );
    const [fixed] = await this.dataSource.query(
      `SELECT coalesce(sum("amountMicros"), 0) AS total FROM fixed_costs WHERE month = $1`,
      [month.toISOString().slice(0, 10)],
    );
    const other = await this.otherProducts({ from: month, to: now });
    const goodBotsInProcess = await this.goodBotsInProcess({
      from: month,
      to: now,
    });
    const perUnit = await this.perUnit({ from: month, to: now });
    const settings = await this.dataSource.query(
      `SELECT "dailyBudgetMicros", "conversationAlertMicros", "spikeMultiplier", "spikeMinMicros" FROM cost_settings WHERE id = 1`,
    );
    return {
      today: microsToUsd(totals.today),
      week: microsToUsd(totals.week),
      month: microsToUsd(totals.month),
      whatsappMonth: microsToUsd(totals.whatsapp),
      fixedMonth: microsToUsd(fixed.total),
      otherProductsMonth: other,
      goodBotsInProcessMonth: goodBotsInProcess,
      monthWithFixed:
        microsToUsd(totals.month) +
        microsToUsd(fixed.total) +
        other +
        goodBotsInProcess,
      unpricedEventsMonth: Number(totals.unpriced),
      ...perUnit,
      dailyBudget: settings[0]
        ? microsToUsd(settings[0].dailyBudgetMicros)
        : null,
      settings: settings[0]
        ? {
            dailyBudget: microsToUsd(settings[0].dailyBudgetMicros),
            conversationAlert: microsToUsd(settings[0].conversationAlertMicros),
            spikeMultiplier: Number(settings[0].spikeMultiplier),
            spikeMin: microsToUsd(settings[0].spikeMinMicros),
          }
        : null,
      alerts: await this.recentAlerts(),
      periodStarts: { today: day, week, month },
    };
  }

  /** Cost per day, assistants' calls and WhatsApp apart. */
  async trend(days = 30, now = new Date()) {
    const n = Math.min(Math.max(1, Math.round(days)), 400);
    const { day } = periodStarts(now);
    const from = new Date(day.getTime() - (n - 1) * DAY_MS);
    const rows: Array<{ d: string; ai: string; whatsapp: string }> =
      await this.dataSource.query(
        `SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS d,
                coalesce(sum("costMicros") FILTER (WHERE kind <> 'whatsapp'), 0) AS ai,
                coalesce(sum("costMicros") FILTER (WHERE kind = 'whatsapp'), 0) AS whatsapp
           FROM usage_events WHERE "createdAt" >= $1
          GROUP BY 1 ORDER BY 1`,
        [from],
      );
    const byDay = new Map(rows.map((row) => [row.d, row]));
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(from.getTime() + i * DAY_MS)
        .toISOString()
        .slice(0, 10);
      const row = byDay.get(d);
      return {
        day: d,
        ai: microsToUsd(row?.ai ?? 0),
        whatsapp: microsToUsd(row?.whatsapp ?? 0),
      };
    });
  }

  async breakdown(dimension: CostDimension, period: Period, limit = 50) {
    const columns: Record<
      CostDimension,
      { key: string; label: string; join?: string }
    > = {
      publisher: {
        key: `e."creatorUserId"::text`,
        label: `coalesce(nullif(trim(u.name), ''), u.email, 'Unknown')`,
        join: `LEFT JOIN users u ON u.id = e."creatorUserId"`,
      },
      assistant: {
        key: `e."chatbotId"::text`,
        label: `coalesce(c.name, 'Setup drafts')`,
        join: `LEFT JOIN chatbots c ON c.id = e."chatbotId"`,
      },
      kind: { key: 'e.kind', label: 'e.kind' },
      model: {
        key: `coalesce(e."modelName", e.kind)`,
        label: `coalesce(e."modelName", e.kind)`,
      },
      channel: { key: 'e.channel', label: 'e.channel' },
    };
    const column = columns[dimension];
    if (!column) throw new BadRequestException('Unknown breakdown.');
    const rows: Array<Record<string, string>> = await this.dataSource.query(
      `SELECT ${column.key} AS key, ${column.label} AS label,
              coalesce(sum(e."costMicros"), 0) AS cost,
              count(*) AS calls,
              coalesce(sum(e."inputTokens" + e."outputTokens"), 0) AS tokens,
              count(*) FILTER (WHERE e."costMicros" IS NULL) AS unpriced
         FROM usage_events e ${column.join ?? ''}
        WHERE e."createdAt" >= $1 AND e."createdAt" < $2
        GROUP BY 1, 2 ORDER BY cost DESC LIMIT $3`,
      [period.from, period.to, limit],
    );
    return rows.map((row) => ({
      key: row.key,
      label: row.label,
      cost: microsToUsd(row.cost),
      calls: Number(row.calls),
      tokens: Number(row.tokens),
      unpriced: Number(row.unpriced),
    }));
  }

  /** Cost per customer conversation and per customer message, this period. */
  async perUnit(period: Period) {
    const [row] = await this.dataSource.query(
      `SELECT coalesce(sum("costMicros"), 0) AS cost,
              count(DISTINCT "conversationId") AS conversations,
              count(DISTINCT "runId") FILTER (WHERE kind = 'customer_reply') AS messages
         FROM usage_events
        WHERE "createdAt" >= $1 AND "createdAt" < $2 AND channel = ANY($3)`,
      [period.from, period.to, CUSTOMER_CHANNELS],
    );
    const cost = microsToUsd(row.cost);
    const conversations = Number(row.conversations);
    const messages = Number(row.messages);
    return {
      customerConversations: conversations,
      customerMessages: messages,
      costPerConversation: conversations ? cost / conversations : null,
      costPerMessage: messages ? cost / messages : null,
    };
  }

  /** One assistant: this period by kind, and its most expensive conversations. */
  async assistant(chatbotId: string, period: Period) {
    const [bot] = await this.dataSource.query(
      `SELECT c.id, c.name, c.created_by AS "creatorUserId", u.email AS "creatorEmail"
         FROM chatbots c LEFT JOIN users u ON u.id = c.created_by WHERE c.id = $1`,
      [chatbotId],
    );
    const byKind: Array<Record<string, string>> = await this.dataSource.query(
      `SELECT kind, coalesce(sum("costMicros"), 0) AS cost, count(*) AS calls
         FROM usage_events WHERE "chatbotId" = $1 AND "createdAt" >= $2 AND "createdAt" < $3
        GROUP BY kind ORDER BY cost DESC`,
      [chatbotId, period.from, period.to],
    );
    const top: Array<Record<string, string>> = await this.dataSource.query(
      `SELECT "conversationId", min(channel) AS channel, coalesce(sum("costMicros"), 0) AS cost,
              count(DISTINCT "runId") AS runs, min("createdAt") AS started
         FROM usage_events
        WHERE "chatbotId" = $1 AND "createdAt" >= $2 AND "createdAt" < $3
          AND "conversationId" IS NOT NULL AND channel = ANY($4)
        GROUP BY "conversationId" ORDER BY cost DESC LIMIT 10`,
      [chatbotId, period.from, period.to, CUSTOMER_CHANNELS],
    );
    return {
      assistant: bot ?? { id: chatbotId, name: null },
      total: byKind.reduce((sum, row) => sum + microsToUsd(row.cost), 0),
      byKind: byKind.map((row) => ({
        kind: row.kind as UsageKind,
        cost: microsToUsd(row.cost),
        calls: Number(row.calls),
      })),
      topConversations: top.map((row) => ({
        conversationId: row.conversationId,
        channel: row.channel,
        cost: microsToUsd(row.cost),
        messages: Number(row.runs),
        started: row.started,
      })),
    };
  }

  /** Learn, Debrief, helpline and the rest, at today's prices (an estimate: llm_usage keeps no price). */
  async otherProducts(period: Period): Promise<number> {
    return this.llmUsageEstimate(
      period,
      `NOT (u.metadata ? 'run_id' AND u.metadata ? 'kind')
       AND coalesce(u.metadata->>'aiTaskId', '') <> ALL($3)`,
    );
  }

  /**
   * MESH1: Good Bots calls made inside ally-be (output screen, exact answers, campaign draft,
   * chaptering…), estimated like "Other Ally products", which counted them until now.
   */
  async goodBotsInProcess(period: Period): Promise<number> {
    return this.llmUsageEstimate(
      period,
      `NOT (u.metadata ? 'run_id' AND u.metadata ? 'kind')
       AND u.metadata->>'aiTaskId' = ANY($3)`,
    );
  }

  /**
   * MESH1: the Good Bots model-call log split by job, model, provider, privacy level or route:
   * cost, calls, failures, fallbacks and median time. Read from `model_calls`.
   */
  async modelCalls(by: ModelCallDimension, period: Period, limit = 100) {
    const columns: Record<ModelCallDimension, string> = {
      job: 'job',
      model: `coalesce(model_served, model_requested, 'unknown')`,
      provider: `coalesce(provider_served, 'unknown')`,
      privacy: `coalesce(privacy_level, 'none')`,
      route: 'route',
    };
    const column = columns[by];
    if (!column) throw new BadRequestException('Unknown breakdown.');
    const rows: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `SELECT ${column} AS key,
                coalesce(sum(cost_micros), 0) AS cost,
                count(*) AS calls,
                count(*) FILTER (WHERE ${FAILED_CALL_SQL}) AS failed,
                count(*) FILTER (WHERE fallback_used) AS fallbacks,
                count(*) FILTER (WHERE ok AND cost_micros IS NULL) AS unpriced,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms)
                  FILTER (WHERE ok) AS p50_ms,
                percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)
                  FILTER (WHERE ok) AS p95_ms
           FROM model_calls
          WHERE occurred_at >= $1 AND occurred_at < $2
          GROUP BY 1 ORDER BY cost DESC, calls DESC LIMIT $3`,
        [period.from, period.to, limit],
      );
    return rows.map((row) => ({
      key: row.key ?? 'unknown',
      cost: microsToUsd(row.cost ?? 0),
      calls: Number(row.calls),
      failed: Number(row.failed),
      fallbacks: Number(row.fallbacks),
      unpriced: Number(row.unpriced),
      p50Ms: row.p50_ms === null ? null : Math.round(Number(row.p50_ms)),
      p95Ms: row.p95_ms === null ? null : Math.round(Number(row.p95_ms)),
    }));
  }

  private async llmUsageEstimate(
    period: Period,
    filter: string,
  ): Promise<number> {
    try {
      const [row] = await this.dataSource.query(
        `WITH current_price AS (
           SELECT DISTINCT ON (p."modelId") m.provider, m.model, p.*
             FROM billing_model_prices p JOIN billing_models m ON m.id = p."modelId"
            WHERE p."effectiveFrom" <= now()::date
            ORDER BY p."modelId", p."effectiveFrom" DESC, p.version DESC)
         SELECT coalesce(sum(
                  (greatest(u."promptTokens" - coalesce(u."cachedTokens", 0), 0) * coalesce(cp."inputPer1MMicros", 0)
                   + coalesce(u."cachedTokens", 0) * coalesce(cp."cachedInputPer1MMicros", cp."inputPer1MMicros", 0)
                   + u."completionTokens" * coalesce(cp."outputPer1MMicros", 0)) / 1000000.0
                  + coalesce(u."audioMs", 0) / 60000.0 * coalesce(cp."unitPriceMicros", 0)
                ), 0) AS cost
           FROM llm_usage u
           JOIN current_price cp ON cp.model = u.model
          WHERE u."occurredAt" >= $1 AND u."occurredAt" < $2
            AND ${filter}`,
        [period.from, period.to, IN_PROCESS_GOOD_BOTS_JOBS],
      );
      return microsToUsd(row?.cost ?? 0);
    } catch {
      return 0;
    }
  }

  async recentAlerts(limit = 20) {
    // FX2 M18 (TF3): the day as a plain date (it showed a raw ISO time), and a "model has no
    // price" alert leaves the list once the model is in Models (it stayed for a week).
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT a.kind, a."subjectKey", to_char(a.day, 'YYYY-MM-DD') AS day, a.detail, a."createdAt"
         FROM cost_alerts a
        WHERE a."createdAt" >= now() - interval '7 days'
          AND NOT (
            a.kind = 'unpriced_model' AND EXISTS (
              SELECT 1 FROM billing_models m
               WHERE m.provider || '/' || m.model = a."subjectKey"
                  OR (a.detail->>'model') = m.model
            )
          )
        ORDER BY a."createdAt" DESC LIMIT $1`,
      [limit],
    );
    return rows;
  }

  /** A period's usage events as CSV (no message text; ids and numbers only). */
  async exportCsv(period: Period): Promise<string> {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT e."createdAt", e."creatorUserId", e."chatbotId", c.name AS assistant, e."conversationId",
              e.channel, e.kind, e."runId", e.step, e.seq, e.provider, e."modelName",
              e."inputTokens", e."cachedTokens", e."outputTokens", e.units, e.unit, e."costMicros"
         FROM usage_events e LEFT JOIN chatbots c ON c.id = e."chatbotId"
        WHERE e."createdAt" >= $1 AND e."createdAt" < $2
        ORDER BY e."createdAt" LIMIT 200000`,
      [period.from, period.to],
    );
    const header = [
      'created_at',
      'creator_user_id',
      'assistant_id',
      'assistant',
      'conversation_id',
      'channel',
      'kind',
      'run_id',
      'step',
      'seq',
      'provider',
      'model',
      'input_tokens',
      'cached_tokens',
      'output_tokens',
      'units',
      'unit',
      'cost_usd',
    ];
    const lines = rows.map((row) =>
      [
        (row.createdAt as Date)?.toISOString?.() ?? row.createdAt,
        row.creatorUserId,
        row.chatbotId,
        row.assistant,
        row.conversationId,
        row.channel,
        row.kind,
        row.runId,
        row.step,
        row.seq,
        row.provider,
        row.modelName,
        row.inputTokens,
        row.cachedTokens,
        row.outputTokens,
        row.units,
        row.unit,
        row.costMicros === null
          ? ''
          : (Number(row.costMicros) / 1_000_000).toFixed(6),
      ]
        .map(csvCell)
        .join(','),
    );
    return [header.join(','), ...lines].join('\n') + '\n';
  }
}

/** Quote a CSV cell, and neutralise spreadsheet formulas (a name starting with = + - @). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
