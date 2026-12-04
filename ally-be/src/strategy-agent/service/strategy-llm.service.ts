import { Injectable } from '@nestjs/common';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  getLlmModels,
  LlmRuntime,
} from 'src/llm/constants/llm-model-registry.constants';
import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import {
  AgentLoopResult,
  AgentLoopToolOutcome,
  AgentToolLoop,
} from 'src/llm-agent/runtime/agent-tool-loop';
import {
  AgentLlmProviderFactory,
  normaliseAgentProvider,
  providerForModel,
} from 'src/llm-agent/service/agent-llm.factory';
import {
  AgentMessage,
  AgentSystemBlock,
  AgentToolDefinition,
  AgentTurnResult,
} from 'src/llm-agent/type/agent-llm.type';
import { LoggerService } from 'src/logger/logger.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { STRATEGY_RUNTIME } from '../constants/strategy-agent.constants';
import { StrategyModelRole } from '../enum/strategy-agent.enum';
import type { StrategyModelChoices } from '../type/strategy-agent.type';
import {
  actualCallUsd,
  estimateCallMaxUsd,
  StrategySpendGate,
} from '../util/strategy-ledger';

/** Which model serves a call, and where a failing provider may retry. */
export interface StrategyTarget {
  provider: string;
  model: string;
  fallback?: { provider: string; model: string };
}

/** The tool a structured call must answer through. */
export interface StrategySubmitTool {
  name: string;
  description: string;
  input_schema: Record<string, any>;
}

export interface StrategyStructuredRequest<T> {
  taskId: string;
  promptCode: string;
  target: StrategyTarget;
  system: string;
  user: string;
  tool: StrategySubmitTool;
  ledger: StrategySpendGate;
  runId: string | null;
  role: StrategyModelRole;
  maxTokens?: number;
  /** Returns an owner-neutral error to repair once, or null when the value is usable. */
  validate?: (value: T) => string | null;
}

export type StrategyStructuredResult<T> =
  | { status: 'ok'; value: T; costUsd: number; model: string }
  | { status: 'budget'; costUsd: number }
  | { status: 'failed'; error: string; costUsd: number };

export interface StrategyResearchRequest {
  taskId: string;
  promptCode: string;
  target: StrategyTarget;
  system: string;
  user: string;
  tools: AgentToolDefinition[];
  execute(
    name: string,
    input: Record<string, any>,
  ): Promise<AgentLoopToolOutcome>;
  describe(name: string, input: Record<string, any>): string;
  ledger: StrategySpendGate;
  runId: string | null;
  /** Adds Anthropic's server-run web search (only when the target is Anthropic). */
  webSearchUses?: number;
  maxIterations?: number;
  signal?: AbortSignal;
}

/** Roles and the tier each falls back to when nothing else names a model. */
export const STRATEGY_ROLE_INFO: Array<{
  role: StrategyModelRole;
  label: string;
  defaultTier: 'fast' | 'reasoning';
}> = [
  {
    role: StrategyModelRole.INTERPRETER,
    label: 'Reads your answers',
    defaultTier: 'fast',
  },
  {
    role: StrategyModelRole.RESEARCHER,
    label: 'Looks things up',
    defaultTier: 'reasoning',
  },
  {
    role: StrategyModelRole.WRITER,
    label: 'Writes the strategy',
    defaultTier: 'reasoning',
  },
  {
    role: StrategyModelRole.SELECTOR,
    label: 'Picks the questions',
    defaultTier: 'reasoning',
  },
  {
    role: StrategyModelRole.CRITIC,
    label: 'Reviews the strategy',
    defaultTier: 'reasoning',
  },
];

const STRATEGY_LOOP_GUARD = {
  FAILURES_BEFORE_WITHHOLD: 3,
  REPEAT_ERROR: 'That already failed; do not retry it.',
  WITHHELD_ERROR:
    'This tool has failed three times in this run and is not available for the rest of it. ' +
    'Carry on without it and say what you could not check.',
} as const;

const chars = (value: unknown): number => {
  try {
    return JSON.stringify(value ?? '').length;
  } catch {
    return 0;
  }
};

/** Retryable on another model: the provider is unusable, not the request. */
const isRetryable = (error: any): boolean => {
  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  if (typeof status === 'number') {
    return [401, 403, 404, 408, 429].includes(status) || status >= 500;
  }
  return true;
};

/** Pull the first JSON object out of prose, for a model that answered in text instead of the tool. */
export function extractJsonObject(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Every Strategy Agent model call, metered and bounded (spec §8, §9).
 *
 * Model choice per role: the owner's pick in Settings, else the prompt row in the Skills Store,
 * else the platform tier (FAST for the interpreter, REASONING for the rest; FAST for every role
 * while the month is degraded). The critic must not share a provider with the writer, so a
 * critic that resolves to the writer's provider moves to a configured model of another provider
 * from the model registry. Nothing is hard-coded to one vendor.
 *
 * Per call: reserve the worst case in the run's ledger first (no reservation, no call), call
 * with an SDK deadline, settle to the actual cost and write one `llm_usage` row (task
 * `strategy_agent`). A provider failure retries once on the tier model.
 */
@Injectable()
export class StrategyLlmService {
  private readonly logger = LoggerService.getInstance(StrategyLlmService.name);
  private readonly loop: AgentToolLoop;

  constructor(
    private readonly resolver: LlmTargetResolverService,
    private readonly factory: AgentLlmProviderFactory,
    private readonly llmUsage: LlmUsageService,
    private readonly prompts: PromptSharedService,
    private readonly configService: AppConfigService,
  ) {
    this.loop = new AgentToolLoop(factory, llmUsage, {
      logTag: 'STRATEGY_AGENT',
      feature: 'strategy-agent',
      guard: STRATEGY_LOOP_GUARD,
      sentences: {
        withheld: 'Skipped a source that kept failing.',
        repeated: 'Skipped a lookup that already failed.',
        threw: 'A lookup failed.',
      },
      closingNote:
        'You are out of lookups. Submit what you found now, and say what you could not check.',
      estimateCallMaxUsd,
      actualCallUsd,
    });
  }

  async loadPrompt(code: string): Promise<string> {
    const resolved = await this.prompts.resolvePrompt(code);
    if (!resolved?.prompt)
      throw new Error(`Prompt template not found: ${code}`);
    return resolved.prompt;
  }

  /** Which model serves a role. `avoidProvider` keeps the critic off the writer's provider. */
  async resolveTarget(input: {
    role: StrategyModelRole;
    taskId: string;
    promptCode: string;
    choices: StrategyModelChoices;
    cheaper: boolean;
    avoidProvider?: string;
  }): Promise<StrategyTarget> {
    const info = STRATEGY_ROLE_INFO.find((r) => r.role === input.role);
    const tier =
      input.cheaper || info?.defaultTier === 'fast'
        ? LlmModelTier.FAST
        : LlmModelTier.REASONING;
    const owner = input.choices?.[input.role];
    const explicit = input.cheaper
      ? { model: this.configService.llmTiers[LlmModelTier.FAST] }
      : owner?.model
        ? { model: owner.model, provider: owner.provider }
        : {};
    const resolved = await this.resolver.resolve({
      taskId: input.taskId,
      tier,
      promptCode: input.promptCode,
      ...explicit,
    });
    const tierModel = resolved.tierModel;
    const tierProvider: string = providerForModel(tierModel) ?? 'openai';
    let provider: string | undefined =
      normaliseAgentProvider(resolved.provider) ??
      providerForModel(resolved.model);
    let model = resolved.model;
    if (!provider || !this.factory.isConfigured(provider)) {
      if (!this.factory.isConfigured(tierProvider)) {
        throw new Error(
          `No provider key for ${resolved.model} or the tier model ${tierModel}.`,
        );
      }
      this.logger.warn(
        `[STRATEGY_AGENT] ${input.role}: ${resolved.model} has no usable provider here; using ${tierModel}.`,
      );
      provider = tierProvider;
      model = tierModel;
    }
    if (
      input.avoidProvider &&
      provider === normaliseAgentProvider(input.avoidProvider)
    ) {
      const other = this.otherProviderModel(provider, tier);
      if (other) {
        provider = other.provider;
        model = other.model;
      } else {
        this.logger.warn(
          `[STRATEGY_AGENT] Only ${provider} is configured; the critic shares the writer's provider.`,
        );
      }
    }
    const fallback =
      tierModel !== model && this.factory.isConfigured(tierProvider)
        ? { provider: tierProvider, model: tierModel }
        : undefined;
    return { provider, model, fallback };
  }

  /**
   * A configured model of another provider, from the model registry. The tier's model is used
   * when it is already of another provider; otherwise the registry's newest ally-be model of a
   * configured provider other than `avoid`, cheap or strong to match the tier.
   */
  private otherProviderModel(
    avoid: string,
    tier: LlmModelTier,
  ): { provider: string; model: string } | null {
    const tierModel = this.configService.llmTiers[tier];
    const tierProvider = providerForModel(tierModel);
    if (
      tierProvider &&
      tierProvider !== avoid &&
      this.factory.isConfigured(tierProvider)
    ) {
      return { provider: tierProvider, model: tierModel };
    }
    const wantsCheap = tier === LlmModelTier.FAST;
    // Newest generation first (the registry lists it last).
    const candidates = getLlmModels(LlmRuntime.ALLY_BE)
      .filter((m) => {
        const p = normaliseAgentProvider(m.provider);
        return p && p !== avoid && this.factory.isConfigured(p);
      })
      .reverse();
    const pick =
      candidates.find(
        (m) => /mini|flash|haiku/i.test(m.model) === wantsCheap,
      ) ?? candidates[0];
    if (!pick) return null;
    return {
      provider: normaliseAgentProvider(pick.provider)!,
      model: pick.model,
    };
  }

  /**
   * One call that must answer through a single submit tool. A call that answers in prose, or
   * whose answer fails `validate`, gets one repair turn.
   */
  async structured<T>(
    request: StrategyStructuredRequest<T>,
  ): Promise<StrategyStructuredResult<T>> {
    const tool: AgentToolDefinition = {
      name: request.tool.name,
      description: request.tool.description,
      input_schema: request.tool.input_schema,
    };
    const system: AgentSystemBlock[] = [{ text: request.system, cache: true }];
    const messages: AgentMessage[] = [{ role: 'user', content: request.user }];
    let costUsd = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const call = await this.call(request, request.target, system, messages, [
        tool,
      ]);
      if (call.status !== 'ok') {
        if (
          call.status === 'failed' &&
          call.retryable &&
          request.target.fallback
        ) {
          const second = await this.call(
            request,
            request.target.fallback,
            system,
            messages,
            [tool],
          );
          if (second.status !== 'ok') {
            return second.status === 'budget'
              ? { status: 'budget', costUsd }
              : { status: 'failed', error: second.error, costUsd };
          }
          Object.assign(call, second);
        } else {
          return call.status === 'budget'
            ? { status: 'budget', costUsd }
            : { status: 'failed', error: call.error, costUsd };
        }
      }
      const ok = call as {
        status: 'ok';
        turn: AgentTurnResult;
        costUsd: number;
        model: string;
      };
      costUsd += ok.costUsd;
      const use = ok.turn.content.find(
        (b) => b.type === 'tool_use' && b.name === tool.name,
      ) as
        | { type: 'tool_use'; id: string; input: Record<string, any> }
        | undefined;
      const text = ok.turn.content
        .filter((b) => b.type === 'text')
        .map((b) => (b as { text: string }).text)
        .join('\n');
      const value = (use?.input ?? extractJsonObject(text)) as T | null;
      let problem: string | null = null;
      if (ok.turn.stopReason === 'max_tokens')
        problem = 'Your answer was cut off. Answer more briefly.';
      else if (!value || typeof value !== 'object') {
        problem = `Answer by calling ${tool.name} once.`;
      } else if (request.validate) problem = request.validate(value);
      if (!problem)
        return { status: 'ok', value: value as T, costUsd, model: ok.model };
      if (attempt === 1) {
        return {
          status: 'failed',
          error: `Unusable answer: ${problem}`,
          costUsd,
        };
      }
      messages.push({ role: 'assistant', content: ok.turn.content });
      if (use) {
        messages.push({
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: use.id,
              content: JSON.stringify({ ok: false, error: problem }),
              is_error: true,
            },
            {
              type: 'text',
              text: `Fix this and call ${tool.name} again: ${problem}`,
            },
          ],
        });
      } else {
        messages.push({ role: 'user', content: `Fix this: ${problem}` });
      }
    }
    return { status: 'failed', error: 'No usable answer.', costUsd };
  }

  private async call(
    request: {
      taskId: string;
      promptCode: string;
      ledger: StrategySpendGate;
      runId: string | null;
      role: StrategyModelRole;
      maxTokens?: number;
    },
    target: { provider: string; model: string },
    system: AgentSystemBlock[],
    messages: AgentMessage[],
    tools: AgentToolDefinition[],
  ): Promise<
    | { status: 'ok'; turn: AgentTurnResult; costUsd: number; model: string }
    | { status: 'budget' }
    | { status: 'failed'; error: string; retryable: boolean }
  > {
    const maxTokens =
      request.maxTokens ?? STRATEGY_RUNTIME.STRUCTURED_MAX_TOKENS;
    const maxUsd = estimateCallMaxUsd(
      target.model,
      chars(system) + chars(messages) + chars(tools),
      maxTokens,
    );
    const reservation = request.ledger.reserve(maxUsd);
    if (!reservation) return { status: 'budget' };
    let turn: AgentTurnResult | null = null;
    try {
      const provider = this.factory.create(target.provider, target.model);
      for await (const event of provider.stream({
        model: target.model,
        system,
        messages,
        tools,
        maxTokens,
        timeoutMs: STRATEGY_RUNTIME.CALL_TIMEOUT_MS,
        toolChoice: 'required',
      })) {
        if (event.type === 'final') turn = event.message;
      }
      if (!turn) throw new Error(`${target.model} returned no response`);
    } catch (error) {
      request.ledger.release(reservation);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[STRATEGY_AGENT] ${request.taskId} on ${target.model} failed: ${message}`,
      );
      return {
        status: 'failed',
        error: message.slice(0, 500),
        retryable: isRetryable(error),
      };
    }
    const costUsd = actualCallUsd(
      target.model,
      turn.usage.inputTokens,
      turn.usage.outputTokens,
      turn.usage.cachedTokens ?? 0,
    );
    request.ledger.settle(reservation, costUsd);
    void this.llmUsage.record({
      provider: target.provider,
      model: target.model,
      task: LlmTask.STRATEGY_AGENT,
      promptTokens: turn.usage.inputTokens,
      completionTokens: turn.usage.outputTokens,
      totalTokens: turn.usage.inputTokens + turn.usage.outputTokens,
      cachedTokens: turn.usage.cachedTokens,
      cacheCreationTokens: turn.usage.cacheCreationTokens,
      metadata: {
        feature: 'strategy-agent',
        aiTaskId: request.taskId,
        promptCode: request.promptCode,
        runId: request.runId,
        role: request.role,
      },
    });
    return { status: 'ok', turn, costUsd, model: target.model };
  }

  /** A bounded research loop (a sub-agent): read-only tools, then a submit tool. */
  async research(request: StrategyResearchRequest): Promise<AgentLoopResult> {
    const useWeb =
      Boolean(request.webSearchUses) &&
      normaliseAgentProvider(request.target.provider) === 'anthropic';
    const run = this.loop.run({
      taskId: request.taskId,
      usageTask: LlmTask.STRATEGY_AGENT,
      target: request.target,
      system: [{ text: request.system, cache: true }],
      messages: [{ role: 'user', content: request.user }],
      tools: request.tools,
      maxIterations:
        request.maxIterations ?? STRATEGY_RUNTIME.RESEARCHER_MAX_ITERATIONS,
      maxTokens: STRATEGY_RUNTIME.RESEARCHER_MAX_TOKENS,
      timeoutMs: STRATEGY_RUNTIME.CALL_TIMEOUT_MS,
      closingPass: true,
      execute: request.execute,
      describe: request.describe,
      metadata: {
        feature: 'strategy-agent',
        aiTaskId: request.taskId,
        promptCode: request.promptCode,
        runId: request.runId,
        role: StrategyModelRole.RESEARCHER,
      },
      gate: request.ledger,
      signal: request.signal,
      ...(useWeb
        ? {
            serverTools: [
              {
                type: 'web_search_20250305',
                name: 'web_search',
                max_uses: request.webSearchUses,
              },
            ],
          }
        : {}),
    });
    for (;;) {
      const next = await run.next();
      if (next.done) return next.value;
    }
  }

  /** Whether the web researcher can run here (it needs an Anthropic key). */
  webSearchAvailable(): boolean {
    return this.factory.isConfigured('anthropic');
  }

  /** The Anthropic model the web researcher runs on: the owner's researcher pick if Anthropic. */
  webResearchTarget(
    choices: StrategyModelChoices,
    cheaper: boolean,
  ): StrategyTarget | null {
    if (!this.webSearchAvailable()) return null;
    const owner = choices?.[StrategyModelRole.RESEARCHER];
    if (
      owner?.model &&
      normaliseAgentProvider(
        owner.provider ?? providerForModel(owner.model) ?? '',
      ) === 'anthropic'
    ) {
      return { provider: 'anthropic', model: owner.model };
    }
    // The registry lists the newest generation last.
    const models = getLlmModels(LlmRuntime.ALLY_BE)
      .filter((m) => normaliseAgentProvider(m.provider) === 'anthropic')
      .reverse();
    const pick = cheaper
      ? models.find((m) => /haiku/i.test(m.model))
      : models.find((m) => /sonnet/i.test(m.model));
    const chosen = pick ?? models[0];
    return chosen ? { provider: 'anthropic', model: chosen.model } : null;
  }
}
