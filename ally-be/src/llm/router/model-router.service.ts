import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { usageContext } from 'src/billing/context/usage-context';
import { IAgentLlmProvider } from 'src/llm-agent/provider/agent-llm-provider.interface';
import {
  AgentLlmProviderFactory,
  providerForModel,
} from 'src/llm-agent/service/agent-llm.factory';
import {
  AgentStreamEvent,
  AgentStreamRequest,
} from 'src/llm-agent/type/agent-llm.type';
import { errorCodeOf, ModelCallService } from '../service/model-call.service';
import {
  BotRouteSettings,
  ModelRouterSettingsService,
  ownAllowlist,
  OwnKeyRoute,
} from './model-router-settings.service';
import { ownKeyErrorCode } from './own-key.constants';

export { ownKeyErrorCode };
import { benchRouteFor } from './bench-route.context';
import { decideRoute, ResolvedSource, RouteDecision } from './route-decision';
import { routerJob } from './router-table.constants';
import { traceDecision } from '../../common/trace/llm-trace';
import { PrivacyLevel, RouteTaken } from './router.types';

export interface RoutedProviderRequest {
  /** AI task registry row id. Required: a Good Bots call always names its job. */
  jobId: string;
  chatbotId?: string | null;
  /** What today's resolution picked. */
  provider: string;
  model: string;
  source: ResolvedSource;
}

export interface RoutedProvider {
  provider: IAgentLlmProvider;
  /** The model id to pass on each stream request (our spelling). */
  model: string;
  decision: RouteDecision;
}

/**
 * MESH1: an adapter for a Good Bots tool loop (the copilot turn), chosen by the
 * router and logged per model request. `LlmCompletionService` does the same for
 * one-shot calls.
 */
@Injectable()
export class ModelRouterService {
  constructor(
    private readonly settings: ModelRouterSettingsService,
    private readonly factory: AgentLlmProviderFactory,
    private readonly modelCalls: ModelCallService,
  ) {}

  async decide(request: RoutedProviderRequest): Promise<{
    decision: RouteDecision;
    bot: BotRouteSettings | null;
    ownKey: OwnKeyRoute | null;
  }> {
    const [bot, state, ownKey] = await Promise.all([
      this.settings.bot(request.chatbotId),
      this.settings.routing(),
      this.settings.ownKeyFor(
        request.chatbotId,
        usageContext.current()?.payerAccountId,
      ),
    ]);
    const decision = decideRoute({
      jobId: request.jobId,
      resolvedModel: request.model,
      resolvedSource: request.source,
      privacy: bot?.privacy ?? PrivacyLevel.STANDARD,
      modelChoice: bot?.modelChoice,
      accountId: bot?.accountId,
      chatbotId: request.chatbotId,
      routerEnabled: state.routerEnabled,
      jobsOn: state.jobsOn,
      sendAllDirect: state.sendAllDirect,
      unavailable: state.unavailable,
      job: state.table?.get(request.jobId),
      mapped: state.mapped?.has(request.jobId),
      allowlist: ownAllowlist(state.allowlist, ownKey),
      ownKey: !!ownKey,
      bench: benchRouteFor(request.jobId),
      canGoDirect: (model) => {
        const vendor = providerForModel(model);
        return !!vendor && this.factory.isConfigured(vendor);
      },
    });
    traceDecision('route_decision', { // [TRACE]
      job: request.jobId,
      model_requested: request.model,
      source: request.source,
      router_enabled: state.routerEnabled,
      jobs_on: state.jobsOn,
      send_all_direct: state.sendAllDirect,
      privacy: bot?.privacy ?? null,
      model_choice: bot?.modelChoice ?? null,
      own_key: !!ownKey,
      decision,
    });
    return { decision, bot, ownKey };
  }

  async provider(request: RoutedProviderRequest): Promise<RoutedProvider> {
    const { decision, bot, ownKey } = await this.decide(request);
    let inner: IAgentLlmProvider;
    if (decision.route === RouteTaken.OPENROUTER) {
      inner = this.factory.createForRoute(
        decision,
        request.provider,
        await this.settings.openRouterFor(decision, ownKey),
      );
    } else {
      const directProvider =
        decision.route === RouteTaken.EMERGENCY_DIRECT
          ? (providerForModel(decision.model) ?? request.provider)
          : request.provider;
      inner = this.factory.create(directProvider, decision.model);
    }
    const job = routerJob(request.jobId);
    if (!job) return { provider: inner, model: decision.model, decision };
    return {
      provider: new LoggedProvider(
        inner,
        this.modelCalls,
        decision,
        bot,
        request.jobId,
      ),
      model: decision.model,
      decision,
    };
  }
}

/** Writes one call-log row per model request the inner adapter makes. */
class LoggedProvider implements IAgentLlmProvider {
  readonly name: string;

  constructor(
    private readonly inner: IAgentLlmProvider,
    private readonly modelCalls: ModelCallService,
    private readonly decision: RouteDecision,
    private readonly bot: BotRouteSettings | null,
    private readonly jobId: string,
  ) {
    this.name = inner.name;
  }

  async *stream(request: AgentStreamRequest): AsyncGenerator<AgentStreamEvent> {
    const ctx = usageContext.current();
    const started = Date.now();
    const base = {
      job: this.jobId,
      kind: 'completion' as const,
      route: this.decision.route,
      privacyLevel: this.decision.privacy,
      accountId: this.bot?.accountId ?? null,
      chatbotId: this.bot?.chatbotId ?? null,
      conversationId: ctx?.conversationId ?? null,
      runId: ctx?.runId ?? null,
      modelRequested: this.decision.model,
      modelServed: request.model,
      ownModel: Boolean(this.decision.ownModel),
      ownModelOverridden: this.decision.ownModelOverridden ?? null,
      botLanguage: this.bot?.language ?? null,
      templateType: this.bot?.template ?? null,
    };
    try {
      for await (const event of this.inner.stream(request)) {
        if (event.type === 'final') {
          const usage = event.message.usage;
          // MESH2: one id for this call on the call log and its ledger row, and whose key paid.
          const id = randomUUID();
          usage.modelCallId = id;
          if (this.decision.keySource)
            usage.keySource = this.decision.keySource;
          void this.modelCalls.record({
            ...base,
            id,
            keySource: this.decision.keySource ?? null,
            providerServed: usage.providerServed ?? this.inner.name,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            cachedTokens: usage.cachedTokens ?? null,
            reasoningTokens: usage.reasoningTokens ?? null,
            costUsd: usage.costUsd ?? null,
            latencyMs: Date.now() - started,
            ok: true,
          });
        }
        yield event;
      }
    } catch (error) {
      void this.modelCalls.record({
        ...base,
        keySource: this.decision.keySource ?? null,
        latencyMs: Date.now() - started,
        ok: false,
        errorCode: ownKeyErrorCode(this.decision, error) ?? errorCodeOf(error),
      });
      throw error;
    }
  }
}
