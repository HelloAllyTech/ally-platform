import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LoggerService } from 'src/logger/logger.service';
import {
  ModelCall,
  ModelCallOutcome,
  ModelCallThumbs,
} from '../entity/model-call.entity';
import { ROUTER_VERSION } from '../router/router-table.constants';

/** One call, as a caller reports it. No text field exists, on purpose. */
export interface ModelCallRecord {
  job: string;
  kind?: 'completion' | 'embedding' | 'transcription';
  route: string;
  privacyLevel?: string | null;
  accountId?: number | null;
  chatbotId?: string | null;
  conversationId?: string | null;
  runId?: string | null;
  messageId?: string | null;
  modelRequested?: string | null;
  modelServed?: string | null;
  providerServed?: string | null;
  ownModel?: boolean;
  ownModelOverridden?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number | null;
  reasoningTokens?: number | null;
  audioMs?: number | null;
  /** OpenRouter's own figure, when it reported one. */
  costUsd?: number | null;
  latencyMs?: number | null;
  ok: boolean;
  errorCode?: string | null;
  fallbackUsed?: boolean;
  botLanguage?: string | null;
  templateType?: string | null;
  routerVersion?: string;
  occurredAt?: Date;
}

/** Thirteen months, the brief's retention. */
export const MODEL_CALL_RETENTION_DAYS = 396;

const uuidOrNull = (value: unknown): string | null =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;

const short = (value: unknown, max: number): string | null =>
  value === undefined || value === null || value === ''
    ? null
    : String(value).slice(0, max);

/**
 * A short code for an error, never its message: a provider's error text can echo
 * the prompt back, and the log must never hold text.
 */
export const errorCodeOf = (error: unknown): string => {
  const e = error as any;
  const status = e?.status ?? e?.statusCode ?? e?.response?.status;
  if (status === 503) return '503_no_provider';
  if (typeof status === 'number') return String(status);
  const name = String(e?.name ?? e?.constructor?.name ?? '');
  if (
    /timeout|abort/i.test(name) ||
    /timed? ?out/i.test(String(e?.code ?? ''))
  ) {
    return 'timeout';
  }
  if (/ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(String(e?.code ?? ''))) {
    return 'connection';
  }
  return short(name || 'error', 40) as string;
};

/**
 * MESH1: writes the call log and its outcome links. Best effort: a log write
 * never fails or slows the call it describes (errors are logged and dropped).
 */
@Injectable()
export class ModelCallService {
  private readonly logger = LoggerService.getInstance(ModelCallService.name);

  constructor(private readonly dataSource: DataSource) {}

  async record(call: ModelCallRecord): Promise<void> {
    try {
      await this.dataSource.getRepository(ModelCall).insert(this.toRow(call));
    } catch (error) {
      this.logger.warn(
        `model call log write skipped for ${call.job}: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }
  }

  /** The row for a call. Exported for the "no text" test. */
  toRow(call: ModelCallRecord): Partial<ModelCall> {
    let costMicros: string | null = null;
    let costSource: string | null = null;
    if (typeof call.costUsd === 'number' && Number.isFinite(call.costUsd)) {
      costMicros = String(Math.round(call.costUsd * 1_000_000));
      costSource = 'openrouter';
    } else if (call.modelServed && (call.inputTokens || call.outputTokens)) {
      const { costUsd, priced } = computeCostUsd(
        call.modelServed,
        call.inputTokens ?? 0,
        call.outputTokens ?? 0,
        { cacheReadTokens: call.cachedTokens ?? undefined },
      );
      if (priced) {
        costMicros = String(Math.round(costUsd * 1_000_000));
        costSource = 'price_table';
      }
    }
    return {
      ...(call.occurredAt ? { occurredAt: call.occurredAt } : {}),
      accountId:
        typeof call.accountId === 'number' && Number.isFinite(call.accountId)
          ? call.accountId
          : null,
      chatbotId: uuidOrNull(call.chatbotId),
      conversationId: uuidOrNull(call.conversationId),
      runId: short(call.runId, 80),
      messageId: uuidOrNull(call.messageId),
      job: short(call.job, 80) ?? 'unknown',
      kind: call.kind ?? 'completion',
      modelRequested: short(call.modelRequested, 120),
      modelServed: short(call.modelServed, 120),
      providerServed: short(call.providerServed, 60),
      route: call.route,
      privacyLevel: short(call.privacyLevel, 16),
      ownModel: Boolean(call.ownModel),
      ownModelOverridden: short(call.ownModelOverridden, 120),
      inputTokens: Math.max(0, Math.round(call.inputTokens ?? 0)),
      outputTokens: Math.max(0, Math.round(call.outputTokens ?? 0)),
      cachedTokens: call.cachedTokens ?? null,
      reasoningTokens: call.reasoningTokens ?? null,
      audioMs: call.audioMs ?? null,
      costMicros,
      costSource,
      latencyMs:
        typeof call.latencyMs === 'number' ? Math.round(call.latencyMs) : null,
      ok: call.ok,
      errorCode: call.ok ? null : short(call.errorCode ?? 'error', 40),
      fallbackUsed: Boolean(call.fallbackUsed),
      routerVersion: call.routerVersion ?? ROUTER_VERSION,
      botLanguage: short(call.botLanguage, 16),
      templateType: short(call.templateType, 40),
    };
  }

  // ── Outcome links. Each lands on the run's answering call (the agent step). ──

  /** The run ended with an answer, or with "I don't know". */
  async markOutcome(
    runId: string,
    outcome: ModelCallOutcome,
    messageId?: string | null,
  ): Promise<void> {
    await this.updateAnswering(runId, {
      outcome,
      ...(uuidOrNull(messageId) ? { message_id: messageId } : {}),
    });
  }

  async markHandedOver(conversationId: string): Promise<void> {
    await this.updateLatestInConversation(conversationId, {
      handed_over: true,
    });
  }

  async markAskedAgain(conversationId: string): Promise<void> {
    await this.updateLatestInConversation(conversationId, {
      asked_again: true,
    });
  }

  async markThumbs(
    messageId: string,
    thumbs: ModelCallThumbs | null,
  ): Promise<void> {
    if (!uuidOrNull(messageId)) return;
    await this.safeQuery(
      `UPDATE model_calls SET thumbs = $2 WHERE message_id = $1`,
      [messageId, thumbs],
    );
  }

  async markTestScore(runId: string, score: number): Promise<void> {
    await this.updateAnswering(runId, { test_score: clamp01(score) });
  }

  /** Delete rows older than 13 months, in batches. Returns how many went. */
  async purgeExpired(batch = 5000): Promise<number> {
    let total = 0;
    for (;;) {
      const result: any = await this.dataSource.query(
        `DELETE FROM model_calls WHERE id IN (
           SELECT id FROM model_calls
            WHERE occurred_at < now() - make_interval(days => $1)
            LIMIT $2)`,
        [MODEL_CALL_RETENTION_DAYS, batch],
      );
      const deleted = Array.isArray(result) ? Number(result[1] ?? 0) : 0;
      total += deleted;
      if (deleted < batch) return total;
    }
  }

  private async updateAnswering(
    runId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    if (!runId) return;
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const sets = keys.map((key, i) => `${key} = $${i + 2}`).join(', ');
    await this.safeQuery(
      `UPDATE model_calls SET ${sets}
        WHERE id = (SELECT id FROM model_calls
                     WHERE run_id = $1 AND job = 'whatsapp-agent-step' AND ok
                     ORDER BY occurred_at DESC LIMIT 1)`,
      [runId, ...keys.map((key) => fields[key])],
    );
  }

  private async updateLatestInConversation(
    conversationId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    if (!uuidOrNull(conversationId)) return;
    const keys = Object.keys(fields);
    const sets = keys.map((key, i) => `${key} = $${i + 2}`).join(', ');
    await this.safeQuery(
      `UPDATE model_calls SET ${sets}
        WHERE id = (SELECT id FROM model_calls
                     WHERE conversation_id = $1 AND job = 'whatsapp-agent-step' AND ok
                     ORDER BY occurred_at DESC LIMIT 1)`,
      [conversationId, ...keys.map((key) => fields[key])],
    );
  }

  private async safeQuery(sql: string, params: unknown[]): Promise<void> {
    try {
      await this.dataSource.query(sql, params);
    } catch (error) {
      this.logger.warn(
        `model call outcome skipped: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }
}

const clamp01 = (n: number): number => Math.max(0, Math.min(1, Number(n) || 0));
