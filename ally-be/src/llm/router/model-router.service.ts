import { Injectable } from '@nestjs/common';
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
} from './model-router-settings.service';
import { benchRouteFor } from './bench-route.context';
import { decideRoute, ResolvedSource, RouteDecision } from './route-decision';
import { routerJob } from './router-table.constants';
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

  async decide(
    request: RoutedProviderRequest,
  ): Promise<{ decision: RouteDecision; bot: BotRouteSettings | null }> {
    const [bot, state] = await Promise.all([
      this.settings.bot(request.chatbotId),
      this.settings.routing(),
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
      allowlist: state.allowlist,
      bench: benchRouteFor(request.jobId),
      canGoDirect: (model) => {
        const vendor = providerForModel(model);
        return !!vendor && this.factory.isConfigured(vendor);
      },
    });
    return { decision, bot };
  }

  async provider(request: RoutedProviderRequest): Promise<RoutedProvider> {
    const { decision, bot } = await this.decide(request);
    let inner: IAgentLlmProvider;
    if (decision.route === RouteTaken.OPENROUTER) {
      inner = this.factory.createForRoute(
        decision,
        request.provider,
        await this.settings.openRouter(),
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
          void this.modelCalls.record({
            ...base,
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
        latencyMs: Date.now() - started,
        ok: false,
        errorCode: errorCodeOf(error),
      });
      throw error;
    }
  }
}
