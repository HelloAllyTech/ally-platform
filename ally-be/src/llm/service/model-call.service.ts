import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { usageContext } from 'src/billing/context/usage-context';
import { ModelCall } from '../entity/model-call.entity';
import { priceModelCall } from '../util/call-price.util';
import { currentBenchRoute } from '../router/bench-route.context';
import { ROUTER_VERSION } from '../router/router-table.constants';
import { callPart } from '../router/recipe/call-part';
import {
  OWN_KEY_REFUSED_CODE,
  OWN_KEY_REFUSED_EVENT,
  OwnKeyRefused,
} from '../router/own-key.constants';

/** One call, as a caller reports it. No text field exists, on purpose. */
export interface ModelCallRecord {
  job: string;
  /**
   * FX20 B4: a failed or cancelled call's input, estimated from what was sent (the vendor may bill
   * it). Priced as input only, `cost_source = 'estimated'`. Never on a call that answered.
   */
  estimatedInputTokens?: number | null;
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
  /** The test bench run; read from the bench context when not given. */
  benchRunId?: string | null;
  /** MESH2: the attempt's id, the same on its `usage_events` row (`modelCallId`). */
  id?: string | null;
  /** MESH2: whose OpenRouter key paid: `ally` or `own` (the builder's). */
  keySource?: 'ally' | 'own' | null;
  /** RO1 H: the recipe part the call belongs to (ally-ai's `call_part`); null when none owns it. */
  part?: string | null;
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

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async record(call: ModelCallRecord): Promise<void> {
    // MESH2: OpenRouter refused a builder's own key on a live call (ally-ai's or ally-be's):
    // the key is marked failing and the builder hears at once. Bench runs never count.
    if (
      call.keySource === 'own' &&
      call.errorCode === OWN_KEY_REFUSED_CODE &&
      !call.benchRunId
    ) {
      const refused: OwnKeyRefused = {
        chatbotId: call.chatbotId ?? null,
        accountId: usageContext.current()?.payerAccountId ?? null,
      };
      this.events?.emit(OWN_KEY_REFUSED_EVENT, refused);
    }
    try {
      const row = this.toRow(call);
      // SV3-35: ally-ai's calls arrive with no usage context; the conversation knows its channel.
      if (!row.channel && row.conversationId) {
        row.channel = await this.channelOf(row.conversationId);
      }
      await this.dataSource.getRepository(ModelCall).insert(row);
      // MESH2: the ledger's cost wins (it's what was charged), so the call log and the ledger
      // match per call. A usage row recorded before this one is applied here; one recorded
      // after applies itself (`UsageEventService.record`).
      const id = uuidOrNull(call.id);
      if (id) {
        await this.dataSource.query(
          `UPDATE model_calls m SET cost_micros = e."costMicros", cost_source = 'ledger'
             FROM usage_events e
            WHERE m.id = $1 AND e."modelCallId" = $1 AND e."costMicros" IS NOT NULL`,
          [id],
        );
      }
    } catch (error) {
      this.logger.warn(
        `model call log write skipped for ${call.job}: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }
  }

  /** SV3-35: a conversation's channel (`web`, `whatsapp` …), or null. Never fails a write. */
  private async channelOf(conversationId: string): Promise<string | null> {
    try {
      const rows = (await this.dataSource.query(
        `SELECT channel FROM chatbot_conversations WHERE id = $1`,
        [conversationId],
      )) as { channel?: string | null }[] | undefined;
      return short(rows?.[0]?.channel ?? null, 16);
    } catch {
      return null;
    }
  }

  /** The row for a call. Exported for the "no text" test. */
  toRow(call: ModelCallRecord): Partial<ModelCall> {
    // RO1 E: the one per-call price (OpenRouter's real figure, else tokens × our table, else
    // none: never a silent $0).
    const estimate = estimatedInputOf(call);
    const price = estimate
      ? estimatedPrice(call.modelServed ?? call.modelRequested, estimate)
      : priceModelCall({
          reportedUsd: call.costUsd,
          model: call.modelServed ?? call.modelRequested,
          inputTokens: call.inputTokens,
          outputTokens: call.outputTokens,
          cachedTokens: call.cachedTokens,
        });
    const costMicros = price.usd === null ? null : costMicrosText(price.usd);
    const costSource = price.source;
    const id = uuidOrNull(call.id);
    return {
      ...(id ? { id } : {}),
      ...(call.occurredAt ? { occurredAt: call.occurredAt } : {}),
      keySource:
        call.keySource === 'own' || call.keySource === 'ally'
          ? call.keySource
          : null,
      accountId:
        typeof call.accountId === 'number' && Number.isFinite(call.accountId)
          ? call.accountId
          : null,
      chatbotId: uuidOrNull(call.chatbotId),
      conversationId: uuidOrNull(call.conversationId),
      // SV3-35: the channel from the usage context (the router job's name says whatsapp for all).
      channel: short(usageContext.current()?.channel ?? null, 16),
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
      inputTokens: Math.max(0, Math.round(estimate ?? call.inputTokens ?? 0)),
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
      // FX20 G4: a call that didn't say its part gets its job's (`callPart`).
      part: short(call.part ?? callPart(call.job), 90),
      benchRunId: uuidOrNull(
        call.benchRunId === undefined
          ? currentBenchRoute()?.runId
          : call.benchRunId,
      ),
    };
  }

  // ── Outcome links: `ModelCallLinkerService` fills the rest from what the engine stores. ──

  /** The test bench's score for a run, on its answering call. */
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

/**
 * FX21 TA-29: a call's cost in micros as stored (`numeric(20,3)`): to a thousandth of a micro, so
 * a short embedding (8 tokens × $0.02 per million = 0.16 micros) is kept, not rounded to 0.
 * The price itself is worked out as before; only the stored figure keeps more decimals. Exported
 * for its test.
 */
export function costMicrosText(usd: number): string {
  const micros = Math.round(usd * 1_000_000_000) / 1000;
  return String(Object.is(micros, -0) ? 0 : micros);
}

/**
 * FX20 B4: the estimate stands only for a failed call that reported no tokens and no price of its
 * own: a vendor's own figure always wins.
 */
function estimatedInputOf(call: ModelCallRecord): number | null {
  const est = call.estimatedInputTokens;
  if (call.ok || typeof est !== 'number' || !Number.isFinite(est) || est <= 0)
    return null;
  if ((call.inputTokens ?? 0) > 0 || (call.outputTokens ?? 0) > 0) return null;
  if (typeof call.costUsd === 'number' && call.costUsd > 0) return null;
  return Math.round(est);
}

function estimatedPrice(
  model: string | null | undefined,
  inputTokens: number,
): { usd: number | null; source: string | null } {
  const price = priceModelCall({ model, inputTokens, outputTokens: 0 });
  return price.usd === null
    ? { usd: null, source: null }
    : { usd: price.usd, source: 'estimated' };
}

/** FX20 B4: about four characters a token; an estimate, marked as one. */
export function estimateTokens(
  ...texts: (string | null | undefined)[]
): number {
  const chars = texts.reduce((n, t) => n + (t?.length ?? 0), 0);
  return Math.ceil(chars / 4);
}
