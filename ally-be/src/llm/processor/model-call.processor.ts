import { Injectable } from '@nestjs/common';
import { PROCESSOR_EVENT_TYPES } from 'src/ai/constants/processor.constants';
import { BaseEventProcessor } from 'src/ai/processors/base-processor.interface';
import { ModelRouterSettingsService } from '../router/model-router-settings.service';
import { ModelCallService } from '../service/model-call.service';

/** One call-log row as ally-ai sends it (`app/core/llm_usage/emitter.py`). */
export interface ModelCallMessageData {
  job?: string;
  kind?: 'completion' | 'embedding' | 'transcription';
  route?: string;
  privacy_level?: string | null;
  model_requested?: string | null;
  model_served?: string | null;
  provider_served?: string | null;
  own_model?: boolean;
  own_model_overridden?: string | null;
  input_tokens?: number | null;
  /** FX20 B4: a failed call's estimated input. */
  estimated_input_tokens?: number | null;
  output_tokens?: number | null;
  cached_tokens?: number | null;
  reasoning_tokens?: number | null;
  cost_usd?: number | null;
  latency_ms?: number | null;
  ok?: boolean;
  error_code?: string | null;
  fallback_used?: boolean;
  router_version?: string;
  bot_language?: string | null;
  template_type?: string | null;
  run_id?: string | null;
  chatbot_id?: string | null;
  conversation_id?: string | null;
  /** Test bench only. */
  bench_run_id?: string | null;
  /** MESH2: the attempt's id, also on its `llm_usage` row. */
  id?: string | null;
  /** MESH2: whose OpenRouter key paid (`ally` or `own`). */
  key_source?: 'ally' | 'own' | null;
  /** RO1 H: the recipe part the call belongs to. */
  part?: string | null;
}

export interface ModelCallMessage {
  message_type: string;
  timestamp?: number;
  data?: { model_call?: ModelCallMessageData };
}

/**
 * MESH1: stores ally-ai's call-log rows (message_type "model_call"). The bot's
 * account, language and template are filled from the bot when the row has no
 * ticket (the router off: today's calls, logged for the baseline). Best effort
 * and never rethrows: the log is loss-tolerant, like usage analytics.
 */
@Injectable()
export class ModelCallProcessor extends BaseEventProcessor {
  constructor(
    private readonly modelCalls: ModelCallService,
    private readonly settings: ModelRouterSettingsService,
  ) {
    super();
  }

  getEventType(): string {
    return PROCESSOR_EVENT_TYPES.MODEL_CALL;
  }

  async process(message: ModelCallMessage): Promise<void> {
    const row = message?.data?.model_call;
    if (!row?.job || !row.route || typeof row.ok !== 'boolean') return;
    try {
      const bot = await this.settings.bot(row.chatbot_id ?? null);
      await this.modelCalls.record({
        job: row.job,
        kind: row.kind,
        route: row.route,
        privacyLevel: row.privacy_level ?? bot?.privacy ?? null,
        accountId: bot?.accountId ?? null,
        chatbotId: row.chatbot_id ?? null,
        conversationId: row.conversation_id ?? null,
        runId: row.run_id ?? null,
        modelRequested: row.model_requested ?? null,
        modelServed: row.model_served ?? null,
        providerServed: row.provider_served ?? null,
        ownModel: Boolean(row.own_model),
        ownModelOverridden: row.own_model_overridden ?? null,
        inputTokens: row.input_tokens ?? 0,
        estimatedInputTokens: row.estimated_input_tokens ?? null,
        outputTokens: row.output_tokens ?? 0,
        cachedTokens: row.cached_tokens ?? null,
        reasoningTokens: row.reasoning_tokens ?? null,
        costUsd: row.cost_usd ?? null,
        latencyMs: row.latency_ms ?? null,
        ok: row.ok,
        errorCode: row.error_code ?? null,
        fallbackUsed: Boolean(row.fallback_used),
        routerVersion: row.router_version,
        botLanguage: row.bot_language ?? bot?.language ?? null,
        templateType: row.template_type ?? bot?.template ?? null,
        benchRunId: row.bench_run_id ?? null,
        id: row.id ?? null,
        keySource: row.key_source ?? null,
        part: row.part ?? null,
        occurredAt: message.timestamp
          ? new Date(message.timestamp * 1000)
          : undefined,
      });
    } catch (error) {
      this.logError(
        `model call row skipped for ${row.job}: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }
  }
}
