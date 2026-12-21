import { Injectable, Logger, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { callConfigForAiTask } from 'src/llm/constants/ai-task-registry.constants';
import {
  inferProvider,
  LlmTargetResolverService,
  LlmTargetSource,
  ResolvedLlmTarget,
} from 'src/llm/service/llm-target-resolver.service';
import {
  AgentMessage,
  AgentStopReason,
  AgentUsage,
} from '../type/agent-llm.type';
import { AgentLlmProviderFactory, providerForModel } from './agent-llm.factory';
import { IAgentLlmProvider } from '../provider/agent-llm-provider.interface';
import {
  InProcessLlmUsage,
  LLM_IN_PROCESS_USAGE_EVENT,
} from '../type/in-process-usage.event';
import { usageContext } from 'src/billing/context/usage-context';
import { routerJob } from 'src/llm/router/router-table.constants';
import { benchRouteFor } from 'src/llm/router/bench-route.context';
import { decideRoute, RouteDecision } from 'src/llm/router/route-decision';
import { ownKeyErrorCode } from 'src/llm/router/own-key.constants';
import { PrivacyLevel, RouteTaken } from 'src/llm/router/router.types';
import {
  BotRouteSettings,
  ModelRouterSettingsService,
  ownAllowlist,
  OwnKeyRoute,
} from 'src/llm/router/model-router-settings.service';
import { openRouterProviderPrefs, strictTagsFor } from 'src/llm/router/privacy';
import { toOpenRouterModel } from 'src/llm/router/openrouter-model';
import {
  errorCodeOf,
  estimateTokens,
  ModelCallService,
} from 'src/llm/service/model-call.service';

export interface LlmCompletionRequest {
  /** AI-task-registry row id. Identifies the call for config and for the screen. */
  taskId: string;
  /** Usage label written to `llm_usage.task`. Null for calls that record none. */
  task: LlmTask | null;
  /** System instruction. Empty string when the prompt carries everything. */
  system?: string;
  /** Convenience for the common single-user-turn shape. */
  prompt?: string;
  /** Full message list, for callers that need more than one turn. */
  messages?: AgentMessage[];
  maxTokens: number;
  /** Gemini 3+ only (see `AgentStreamRequest.thinkingLevel`); every other model ignores it. */
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  temperature?: number;
  /**
   * Demand a bare JSON object. Each provider reaches it differently and the
   * adapters own that difference — see `AgentStreamRequest.jsonMode`.
   */
  jsonMode?: boolean;
  timeoutMs?: number;
  /** Prompt row whose provider/model may override the task row. */
  promptCode?: string;
  /** Explicit override, above every configured layer. */
  model?: string;
  provider?: string;
  /** Passed through to the usage row for cost attribution. */
  usageMetadata?: Record<string, any>;
  scenarioSessionId?: string;
  /**
   * MESH1: the bot this call works for, so the router applies its privacy level
   * and model choice. Read from `usageMetadata.chatbotId` or the usage context
   * when absent.
   */
  chatbotId?: string | null;
}

export interface LlmCompletionResult {
  text: string;
  /** What actually ran, which is not always what was asked for. */
  provider: string;
  model: string;
  source: LlmTargetSource;
  usage: AgentUsage;
  /**
   * Why the model stopped. `max_tokens` means the output was cut by the
   * caller's `maxTokens` and `text` is incomplete — on gpt-5-family models the
   * cap also counts reasoning tokens, so a budget that looks generous for the
   * visible output can still truncate it. Before this was surfaced a capped
   * JSON reply parsed as `{}` and looked like "nothing to extract".
   */
  stopReason: AgentStopReason;
  /**
   * Set when the selected target failed and the tier default served the call
   * instead. Present on the result rather than only in the logs because a
   * caller storing this output needs to be able to record which model produced
   * it — a score or a summary is not comparable across models.
   */
  fellBackFrom?: { provider: string; model: string; reason: string };
  /** MESH1: how the call was reached (`openrouter`, `direct`…). */
  route?: RouteTaken;
}

/** MESH1: what a Good Bots call carries into the call log. */
interface RoutingContext {
  decision: RouteDecision;
  bot: BotRouteSettings | null;
  fallbackUsed: boolean;
  /** MESH2: the account whose own OpenRouter key pays, when the decision says `own`. */
  ownKey?: OwnKeyRoute | null;
}

/** Errors worth retrying elsewhere: the provider is unusable, not the request. */
const isRetryableProviderFailure = (error: any): boolean => {
  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  if (typeof status === 'number') {
    // 401/403 — the credential is dead or revoked. This is the case that
    // started all of this: a key that is present, so every "is it configured"
    // check passes, and invalid, so every call fails.
    // 404 — the model id was retired under us.
    // 408/429/5xx — transient or capacity.
    return (
      status === 401 ||
      status === 403 ||
      status === 404 ||
      status === 408 ||
      status === 429 ||
      status >= 500
    );
  }
  // No status: a socket hangup, a DNS failure, or our own timeout. Retryable —
  // the request never reached a model, so nothing about it was rejected.
  return true;
};

/**
 * One provider-agnostic, non-streaming LLM call.
 *
 * Replaces ten services that each held `new Anthropic(...)` and read
 * `configService.anthropic.autofillModel`. Because the model and the SDK were
 * one decision made ten times, moving a task to another vendor meant editing
 * that service — and when the shared Anthropic credential lapsed, all ten died
 * together with no lever to move them. Here the model is resolved config and
 * the SDK follows from it, so the same incident is a row edit.
 *
 * Built on the existing `IAgentLlmProvider.stream` rather than a fourth set of
 * provider adapters: a one-shot completion is a stream nobody watches, and the
 * three adapters plus their factory (key checks, model -> provider inference,
 * temperature dropping for models that reject one) are already tested. The
 * only thing this adds is the fallback and the usage row.
 */
@Injectable()
export class LlmCompletionService {
  private readonly logger = new Logger(LlmCompletionService.name);
  private readonly deadProviders = new Map<string, Date>();

  constructor(
    private readonly resolver: LlmTargetResolverService,
    private readonly factory: AgentLlmProviderFactory,
    private readonly llmUsage: LlmUsageService,
    // Optional so the eval sandboxes and specs that build this by hand keep
    // today's path: without them the router never runs.
    @Optional() private readonly routerSettings?: ModelRouterSettingsService,
    @Optional() private readonly modelCalls?: ModelCallService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /** MESH2 decision 4: hands one call to billing (charged only with the wallet switch on). */
  private emitUsage(
    callId: string,
    request: LlmCompletionRequest,
    provider: string,
    model: string,
    usage: AgentUsage,
  ): void {
    const event: InProcessLlmUsage = {
      callId,
      taskId: request.taskId,
      provider,
      model,
      usage,
      context: usageContext.current(),
      occurredAt: new Date(),
    };
    this.events?.emit(LLM_IN_PROCESS_USAGE_EVENT, event);
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const job = routerJob(request.taskId);
    if (!job || !this.routerSettings || !this.modelCalls) {
      return this.completeToday(request);
    }
    const routerSettings = this.routerSettings;

    // MESH1: a Good Bots call goes through the router.
    const { tier, neverFallback } = callConfigForAiTask(request.taskId, {
      modelIsExplicit: Boolean(request.model),
    });
    const target = await this.resolver.resolve({
      taskId: request.taskId,
      tier,
      neverFallback,
      promptCode: request.promptCode,
      model: request.model,
      provider: request.provider,
      temperature: request.temperature,
    });
    const chatbotId =
      request.chatbotId ??
      (request.usageMetadata?.chatbotId as string | undefined) ??
      usageContext.current()?.chatbotId ??
      null;
    const [bot, state, ownKey] = await Promise.all([
      routerSettings.bot(chatbotId),
      routerSettings.routing(),
      // Optional chaining: a hand-built settings stub without MESH2 means Ally's key, as before.
      routerSettings.ownKeyFor?.(
        chatbotId,
        usageContext.current()?.payerAccountId ?? null,
      ) ?? null,
    ]);
    const decision = decideRoute({
      jobId: job.id,
      resolvedModel: target.model,
      resolvedSource: target.source,
      privacy: bot?.privacy ?? PrivacyLevel.STANDARD,
      modelChoice: bot?.modelChoice,
      accountId: bot?.accountId,
      chatbotId,
      routerEnabled: state.routerEnabled,
      jobsOn: state.jobsOn,
      sendAllDirect: state.sendAllDirect,
      unavailable: state.unavailable,
      job: state.table?.get(job.id),
      mapped: state.mapped?.has(job.id),
      allowlist: ownAllowlist(state.allowlist, ownKey),
      ownKey: !!ownKey,
      bench: benchRouteFor(job.id),
      canGoDirect: (model) => {
        const vendor = providerForModel(model);
        return !!vendor && this.factory.isConfigured(vendor);
      },
    });

    if (decision.route === RouteTaken.DIRECT) {
      // Today's path, byte for byte; only the call log is new.
      return this.completeToday(request, {
        decision,
        bot,
        fallbackUsed: false,
      });
    }

    if (decision.route === RouteTaken.EMERGENCY_DIRECT) {
      const direct: ResolvedLlmTarget = {
        ...target,
        model: decision.model,
        provider: providerForModel(decision.model) ?? target.provider,
      };
      try {
        return await this.run(request, direct, {
          decision,
          bot,
          fallbackUsed: false,
        });
      } catch (error) {
        const fallback = this.fallbackTarget(direct);
        if (!fallback || !isRetryableProviderFailure(error)) throw error;
        return this.fallback(request, direct, errorCodeOf(error), {
          decision,
          bot,
          fallbackUsed: true,
        });
      }
    }

    // OpenRouter: the standard path. One fallback, at the same privacy level; then, FX20 B1
    // (T20-1), today's direct path, so the person gets an answer.
    try {
      return await this.routedWithRetry(
        request,
        target,
        job,
        decision,
        state,
        bot,
        ownKey,
      );
    } catch (error) {
      if (!this.mayGoDirect(job, decision, error)) throw error;
      this.logger.warn(
        `[ROUTER-DIRECT-FALLBACK] ${request.taskId}: OpenRouter failed ` +
          `(${errorCodeOf(error)}); answering on today's path`,
      );
      const result = await this.completeToday(request, {
        decision: { ...decision, route: RouteTaken.DIRECT },
        bot,
        fallbackUsed: true,
      });
      return {
        ...result,
        fellBackFrom: {
          provider: 'openrouter',
          model: decision.model,
          reason: errorCodeOf(error),
        },
      };
    }
  }

  /**
   * FX20 B1: whether a failed routed call may go direct with today's default. Never after a
   * refused own key or on a bot's own-key route (Ally's key would pay), never for a
   * `neverFallback` job. Any failure counts: an error, a timeout or output that doesn't fit.
   */
  private mayGoDirect(
    job: NonNullable<ReturnType<typeof routerJob>>,
    decision: RouteDecision,
    error: unknown,
  ): boolean {
    if (job.neverFallback) return false;
    if (decision.keySource === 'own') return false;
    if (ownKeyErrorCode(decision, error)) return false;
    return true;
  }

  /** MESH1: the routed call and its one OpenRouter retry, unchanged. */
  private async routedWithRetry(
    request: LlmCompletionRequest,
    target: ResolvedLlmTarget,
    job: NonNullable<ReturnType<typeof routerJob>>,
    decision: RouteDecision,
    state: Awaited<ReturnType<ModelRouterSettingsService['routing']>>,
    bot: BotRouteSettings | null,
    ownKey: OwnKeyRoute | null,
  ): Promise<LlmCompletionResult> {
    try {
      return await this.run(request, target, {
        decision,
        bot,
        fallbackUsed: false,
        ownKey,
      });
    } catch (error) {
      const fallbackModel = job.fallbackModel ?? target.tierModel;
      // RO1 D: a Strict retry is pinned like the first call; a fallback with no provider that
      // keeps nothing is not tried through OpenRouter.
      const fallbackTags =
        decision.privacy === PrivacyLevel.STRICT && fallbackModel
          ? strictTagsFor(
              toOpenRouterModel(fallbackModel),
              state.unavailable?.strictProviders,
            )
          : undefined;
      if (
        (decision.privacy === PrivacyLevel.STRICT && !fallbackTags) ||
        // MESH2: a refused own key is the builder's to fix; never retried, never on Ally's key.
        ownKeyErrorCode(decision, error) ||
        job.neverFallback ||
        !target.fallbackEnabled ||
        !fallbackModel ||
        fallbackModel === decision.model ||
        !isRetryableProviderFailure(error)
      ) {
        throw error;
      }
      this.logger.warn(
        `[ROUTER-FALLBACK] ${request.taskId}: ${decision.model} failed on OpenRouter ` +
          `(${errorCodeOf(error)}); retrying on ${fallbackModel} at ${decision.privacy}`,
      );
      const retryDecision: RouteDecision = {
        ...decision,
        model: fallbackModel,
        openRouterModel: toOpenRouterModel(fallbackModel),
        providerPrefs: openRouterProviderPrefs(decision.privacy, fallbackTags),
      };
      const result = await this.run(
        request,
        { ...target, model: fallbackModel, temperature: undefined },
        { decision: retryDecision, bot, fallbackUsed: true, ownKey },
      );
      return {
        ...result,
        fellBackFrom: {
          provider: 'openrouter',
          model: decision.model,
          reason: errorCodeOf(error),
        },
      };
    }
  }

  /** Today's resolution and fallback, unchanged. `routing` only adds the call log. */
  private async completeToday(
    request: LlmCompletionRequest,
    routing?: RoutingContext,
  ): Promise<LlmCompletionResult> {
    const { tier, neverFallback } = callConfigForAiTask(request.taskId, {
      modelIsExplicit: Boolean(request.model),
    });

    const target = await this.resolver.resolve({
      taskId: request.taskId,
      tier,
      neverFallback,
      promptCode: request.promptCode,
      model: request.model,
      provider: request.provider,
      temperature: request.temperature,
    });

    const now = new Date();
    const deadUntil = this.deadProviders.get(target.provider);
    if (deadUntil && now < deadUntil) {
      return this.fallback(
        request,
        target,
        'provider is cached as dead',
        routing && { ...routing, fallbackUsed: true },
      );
    }

    try {
      return await this.run(request, target, routing);
    } catch (error) {
      const fallback = this.fallbackTarget(target);
      if (!fallback || !isRetryableProviderFailure(error)) {
        throw error;
      }

      const status = (error as any)?.status;
      if (status === 401 || status === 403) {
        // Five minutes. A lapsed key is an operational issue, and this cooldown
        // exists only to stop one such key from flooding the logs.
        const reenableAt = new Date(now.getTime() + 5 * 60 * 1000);
        this.deadProviders.set(target.provider, reenableAt);
      }

      return this.fallback(
        request,
        target,
        (error as Error)?.message ?? String(error),
        routing && { ...routing, fallbackUsed: true },
      );
    }
  }

  private async fallback(
    request: LlmCompletionRequest,
    target: ResolvedLlmTarget,
    reason: string,
    routing?: RoutingContext,
  ): Promise<LlmCompletionResult> {
    const fallback = this.fallbackTarget(target);
    if (!fallback) {
      // Create an error that looks like what the caller would have got from the
      // provider, so its own retry logic can decide what to do.
      const error = new Error(reason);
      (error as any).status = 503;
      throw error;
    }

    let logMessage =
      `[LLM-FALLBACK] ${request.taskId}: ${target.provider}/${target.model} ` +
      `failed (${reason}); retrying on ${fallback.provider}/${fallback.model}`;

    if (target.provider === 'anthropic' && reason.includes('key')) {
      logMessage +=
        ' - SUGGESTION: The Anthropic API key may be invalid or expired. ' +
        'Please check the ANTHROPIC_API_KEY environment variable.';
    }

    if (process.env.NODE_ENV === 'test') {
      this.logger.log(logMessage);
    } else {
      this.logger.warn(logMessage);
    }

    const result = await this.run(request, fallback, routing);
    return {
      ...result,
      fellBackFrom: {
        provider: target.provider,
        model: target.model,
        reason,
      },
    };
  }

  /**
   * The tier default, or undefined when there is nothing to fall back to.
   *
   * Nothing to fall back to means: the task opted out (its output is stored and
   * trended, so a quiet substitution is worse than a failure), the tier default
   * is already what just failed, or its provider has no key here — in which
   * case retrying would fail for a second, more confusing reason.
   */
  private fallbackTarget(
    target: ResolvedLlmTarget,
  ): ResolvedLlmTarget | undefined {
    if (!target.fallbackEnabled) return undefined;
    if (target.model === target.tierModel) return undefined;

    // The floor's own provider (12-17: a Gemini or OpenRouter floor is no longer sent to OpenAI).
    const provider = inferProvider(target.tierModel);
    if (provider !== 'openrouter' && !this.factory.isConfigured(provider)) {
      return undefined;
    }

    return {
      ...target,
      provider,
      model: target.tierModel,
      source: LlmTargetSource.TIER,
      // Temperature is dropped: it was tuned for the model that just failed,
      // and the tier default may not even accept a custom one.
      temperature: undefined,
    };
  }

  /**
   * The adapter for one target. 12-17: an OpenRouter catalog model (`google/gemini-2.5-flash`)
   * goes through OpenRouter with Ally's key (Good Bots admin → Models & routing, else the env
   * key) at the Standard privacy level: no provider that trains on the data. Every other model
   * goes to its vendor, as before.
   */
  private async adapterFor(
    target: ResolvedLlmTarget,
  ): Promise<IAgentLlmProvider> {
    if (target.provider !== 'openrouter') {
      return this.factory.create(target.provider, target.model);
    }
    const openRouter = this.routerSettings
      ? await this.routerSettings.openRouter()
      : this.factory.envOpenRouter;
    return this.factory.createOpenRouter(
      openRouter,
      openRouterProviderPrefs(PrivacyLevel.STANDARD),
    );
  }

  private async run(
    request: LlmCompletionRequest,
    target: ResolvedLlmTarget,
    routing?: RoutingContext,
  ): Promise<LlmCompletionResult> {
    if (routing) return this.runLogged(request, target, routing);
    const provider = await this.adapterFor(target);

    const stream = provider.stream({
      model: target.model,
      system: request.system ?? '',
      messages: this.toMessages(request),
      maxTokens: request.maxTokens,
      ...(target.temperature !== undefined
        ? { temperature: target.temperature }
        : {}),
      ...(request.jsonMode ? { jsonMode: true } : {}),
      ...(request.thinkingLevel
        ? { thinkingLevel: request.thinkingLevel }
        : {}),
      ...(request.timeoutMs !== undefined
        ? { timeoutMs: request.timeoutMs }
        : {}),
    });

    let text = '';
    let usage: AgentUsage = { inputTokens: 0, outputTokens: 0 };
    let stopReason: AgentStopReason = 'other';
    for await (const event of stream) {
      if (event.type === 'final') {
        // Read the assembled turn rather than the deltas: identical text, and
        // it is the only place usage and the stop reason arrive.
        text = event.message.content
          .filter((block) => block.type === 'text')
          .map((block) => (block as { text: string }).text)
          .join('');
        usage = event.message.usage;
        stopReason = event.message.stopReason;
      }
    }

    void this.llmUsage.record({
      provider: provider.name,
      model: target.model,
      task: request.task ?? LlmTask.UNKNOWN,
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      cachedTokens: usage.cachedTokens,
      scenarioSessionId: request.scenarioSessionId,
      metadata: {
        ...(request.usageMetadata ?? {}),
        aiTaskId: request.taskId,
        modelSource: target.source,
      },
    });
    this.emitUsage(randomUUID(), request, provider.name, target.model, usage);

    return {
      text: text.trim(),
      provider: provider.name,
      model: target.model,
      source: target.source,
      usage,
      stopReason,
    };
  }

  /**
   * MESH1: one attempt of a Good Bots call, through the router's choice of
   * adapter, with its call-log row (ok or failed). The usage row is written as
   * today, so nothing that reads `llm_usage` changes.
   */
  private async runLogged(
    request: LlmCompletionRequest,
    target: ResolvedLlmTarget,
    routing: RoutingContext,
  ): Promise<LlmCompletionResult> {
    const { decision, bot, fallbackUsed } = routing;
    const routed = decision.route === RouteTaken.OPENROUTER;
    const model = routed ? decision.model : target.model;
    const keySource = routed ? (decision.keySource ?? 'ally') : null;
    // MESH2: one id per attempt, on the call log and the usage row alike.
    const id = randomUUID();
    const ctx = usageContext.current();
    const started = Date.now();
    let provider: IAgentLlmProvider;
    try {
      provider = routed
        ? this.factory.createForRoute(
            decision,
            target.provider,
            typeof (this.routerSettings as Partial<ModelRouterSettingsService>)
              .openRouterFor === 'function'
              ? await this.routerSettings!.openRouterFor(
                  decision,
                  routing.ownKey ?? null,
                )
              : await this.routerSettings!.openRouter(),
          )
        : await this.adapterFor({ ...target, model });
    } catch (error) {
      void this.modelCalls?.record({
        id,
        keySource,
        job: request.taskId,
        kind: 'completion',
        route: decision.route,
        privacyLevel: decision.privacy,
        accountId: bot?.accountId ?? null,
        chatbotId: bot?.chatbotId ?? null,
        modelRequested: decision.model,
        ok: false,
        estimatedInputTokens: estimateTokens(
          request.system,
          request.prompt,
          // Length only: the text is never stored.
          request.messages ? JSON.stringify(request.messages) : null,
        ),
        errorCode: ownKeyErrorCode(decision, error) ?? errorCodeOf(error),
      });
      throw error;
    }
    const base = {
      id,
      keySource,
      job: request.taskId,
      kind: 'completion' as const,
      route: decision.route,
      privacyLevel: decision.privacy,
      accountId: bot?.accountId ?? null,
      chatbotId: bot?.chatbotId ?? null,
      conversationId:
        (request.usageMetadata?.conversationId as string | undefined) ??
        ctx?.conversationId ??
        null,
      runId: ctx?.runId ?? null,
      modelRequested: decision.model,
      ownModel: Boolean(decision.ownModel),
      ownModelOverridden: decision.ownModelOverridden ?? null,
      fallbackUsed,
      botLanguage: bot?.language ?? null,
      templateType: bot?.template ?? null,
    };

    let text = '';
    let usage: AgentUsage = { inputTokens: 0, outputTokens: 0 };
    let stopReason: AgentStopReason = 'other';
    try {
      const stream = provider.stream({
        model,
        system: request.system ?? '',
        messages: this.toMessages(request),
        maxTokens: request.maxTokens,
        ...(target.temperature !== undefined
          ? { temperature: target.temperature }
          : {}),
        ...(request.jsonMode ? { jsonMode: true } : {}),
        ...(request.timeoutMs !== undefined
          ? { timeoutMs: request.timeoutMs }
          : {}),
      });
      for await (const event of stream) {
        if (event.type === 'final') {
          text = event.message.content
            .filter((block) => block.type === 'text')
            .map((block) => (block as { text: string }).text)
            .join('');
          usage = event.message.usage;
          stopReason = event.message.stopReason;
        }
      }
    } catch (error) {
      void this.modelCalls?.record({
        ...base,
        modelServed: model,
        providerServed: routed ? null : provider.name,
        latencyMs: Date.now() - started,
        ok: false,
        estimatedInputTokens: estimateTokens(
          request.system,
          request.prompt,
          // Length only: the text is never stored.
          request.messages ? JSON.stringify(request.messages) : null,
        ),
        errorCode: ownKeyErrorCode(decision, error) ?? errorCodeOf(error),
      });
      throw error;
    }

    usage = { ...usage, modelCallId: id, ...(keySource ? { keySource } : {}) };
    void this.modelCalls?.record({
      ...base,
      modelServed: model,
      providerServed: usage.providerServed ?? provider.name,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cachedTokens: usage.cachedTokens ?? null,
      reasoningTokens: usage.reasoningTokens ?? null,
      costUsd: usage.costUsd ?? null,
      latencyMs: Date.now() - started,
      ok: true,
    });
    void this.llmUsage.record({
      provider: provider.name,
      model,
      task: request.task ?? LlmTask.UNKNOWN,
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      cachedTokens: usage.cachedTokens,
      scenarioSessionId: request.scenarioSessionId,
      metadata: {
        ...(request.usageMetadata ?? {}),
        aiTaskId: request.taskId,
        modelSource: target.source,
        route: decision.route,
        model_call_id: id,
        ...(keySource ? { key_source: keySource } : {}),
        ...(usage.costUsd != null ? { cost_usd: usage.costUsd } : {}),
      },
    });
    this.emitUsage(id, request, provider.name, model, usage);

    return {
      text: text.trim(),
      provider: provider.name,
      model,
      source: target.source,
      usage,
      stopReason,
      route: decision.route,
    };
  }

  private toMessages(request: LlmCompletionRequest): AgentMessage[] {
    if (request.messages?.length) return request.messages;
    return [{ role: 'user', content: request.prompt ?? '' }];
  }
}
