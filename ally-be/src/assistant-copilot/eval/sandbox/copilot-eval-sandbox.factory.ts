import { Injectable } from '@nestjs/common';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { AgentLlmProviderFactory } from 'src/llm-agent/service/agent-llm.factory';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { crisisByKeywords } from 'src/chatbot/engine/emergency-keywords';
import { AssistantCopilotInterviewService } from '../../service/assistant-copilot-interview.service';
import { AssistantCopilotOrchestratorService } from '../../service/assistant-copilot-orchestrator.service';
import { AssistantCopilotToolsService } from '../../service/assistant-copilot-tools.service';
import type { CopilotPass } from '../../service/assistant-copilot-metering.service';
import type {
  CopilotEvalBot,
  CopilotEvalOverrides,
} from '../type/copilot-eval.type';
import { CopilotEvalStores } from './copilot-eval-stores';

/** Everything one run needs, built fresh for that run. */
export interface CopilotEvalSandbox {
  stores: CopilotEvalStores;
  orchestrator: AssistantCopilotOrchestratorService;
  interview: AssistantCopilotInterviewService;
  /** One-shot calls (the judge), billed to the run and labelled as eval spend. */
  llmCompletion: LlmCompletionService;
  /** Estimated spend so far, every model call in the run. */
  costUsd: () => number;
}

/**
 * Builds a sandboxed good bot copilot for one eval run: the real orchestrator, the real tools
 * service and the real interview service, wired to in-memory stores (`CopilotEvalStores`) instead
 * of the copilot's tables, the bot's settings and its knowledge.
 *
 * What is real, and why: the model calls (that is what is being tested), the turn runner and its
 * checks, every tool's own code, and the registry's write rules (the stores apply them).
 *
 * What is swapped:
 * - the stores, so nothing is written to a table and no real bot is read or changed;
 * - prompt text and model settings, from the run's overrides, the way a candidate prompt edit is
 *   tried before it goes live. Read through a facade in front of PromptSharedService (and a
 *   resolver built on it, so the Researcher's model follows a candidate too), so nothing live
 *   ever sees them;
 * - usage, relabelled COPILOT_EVAL so eval spend is not reported as real copilot use, and summed
 *   into the run's cost; no usage event and no credit is charged to anyone;
 * - the copilot's on switch and its admin turn settings: the sandbox runs whatever is configured
 *   in production, even while the copilot is switched off there;
 * - the knowledge book (off: its tools write the book), template upgrades (off), template
 *   installs (none: every bot here starts from scratch), list, test-question and team actions
 *   (off), and the crisis check on an exact answer (its keyword half only).
 */
@Injectable()
export class CopilotEvalSandboxFactory {
  constructor(
    private readonly configService: AppConfigService,
    private readonly promptSharedService: PromptSharedService,
    private readonly llmUsage: LlmUsageService,
    private readonly agentLlmFactory: AgentLlmProviderFactory,
  ) {}

  create(options: {
    evalRunId: string;
    bot: CopilotEvalBot;
    overrides?: CopilotEvalOverrides | null;
  }): CopilotEvalSandbox {
    const stores = new CopilotEvalStores(options.bot);
    let cost = 0;
    const overrides = options.overrides ?? {};

    const realPrompts = this.promptSharedService;
    const prompts = new Proxy(realPrompts, {
      get(target, property, receiver) {
        if (property === 'getPromptByCode') {
          return async (code: string, ...rest: unknown[]) => {
            const candidate = overrides.prompts?.[code];
            return typeof candidate === 'string'
              ? candidate
              : (target.getPromptByCode as any)(code, ...rest);
          };
        }
        if (property === 'getPromptLlmConfig') {
          return async (code: string) => {
            const live = await target.getPromptLlmConfig(code);
            const candidate = overrides.llmConfig?.[code];
            if (!candidate) return live;
            const pick = <T>(
              next: T | null | undefined,
              current: T | undefined,
            ) => (next === undefined ? current : (next ?? undefined));
            return {
              provider: pick(candidate.provider, live.provider),
              model: pick(candidate.model, live.model),
              temperature: pick(candidate.temperature, live.temperature),
            };
          };
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as PromptSharedService;

    const realUsage = this.llmUsage;
    const usage = {
      record: (params: Parameters<LlmUsageService['record']>[0]) => {
        cost += computeCostUsd(
          params.model ?? '',
          params.promptTokens ?? 0,
          params.completionTokens ?? 0,
          {
            cacheReadTokens: params.cachedTokens ?? 0,
            cacheCreationTokens: params.cacheCreationTokens ?? 0,
          },
        ).costUsd;
        return realUsage.record({
          ...params,
          task: LlmTask.COPILOT_EVAL,
          metadata: {
            ...(params.metadata ?? {}),
            evalRunId: options.evalRunId,
            evalOf: String(params.task ?? ''),
          },
        });
      },
    } as unknown as LlmUsageService;

    // The copilot's own passes are metered here: usage relabelled, no usage event, no credit.
    const metering = {
      assertCanRun: async () => undefined,
      record: async (pass: CopilotPass) => {
        if (pass.analyticsRecorded) return;
        const input = pass.usage?.inputTokens ?? 0;
        const output = pass.usage?.outputTokens ?? 0;
        await Promise.resolve(
          usage.record({
            provider: pass.provider,
            model: pass.model,
            task: pass.llmTask,
            promptTokens: input,
            completionTokens: output,
            totalTokens: input + output,
            cachedTokens: pass.usage?.cachedTokens ?? undefined,
            cacheCreationTokens: pass.usage?.cacheCreationTokens ?? undefined,
            metadata: { step: pass.step, aiTaskId: pass.taskId },
          } as Parameters<LlmUsageService['record']>[0]),
        ).catch(() => undefined);
      },
    };

    const resolver = new LlmTargetResolverService(this.configService, prompts);
    const llmCompletion = new LlmCompletionService(
      resolver,
      this.agentLlmFactory,
      usage,
    );

    const realConfig = this.configService;
    const config = {
      get assistantCopilot() {
        return { ...realConfig.assistantCopilot, enabled: true };
      },
    } as unknown as AppConfigService;

    // OX1 E16: a crisis question is refused when proposed. The keyword half of the real check;
    // its second half reads the bot's reply templates, which a made-up bot has none of.
    const exactAnswers = {
      crisisQuestion: async (
        chatbot: { safetyPack?: string | null },
        texts: string[],
      ) =>
        texts.find((text) =>
          crisisByKeywords(text, chatbot.safetyPack ?? null),
        ) ?? null,
    };
    const interview = new AssistantCopilotInterviewService(
      stores.access as never,
      stores.sessions as never,
      stores.messages as never,
      stores.registry as never,
      stores.knowledge as never,
      stores.installs as never,
      undefined,
    );
    const tools = new AssistantCopilotToolsService(
      stores.registry as never,
      stores.changes as never,
      stores.knowledge as never,
      stores.thread as never,
      stores.sessions as never,
      stores.goLive as never,
      stores.catchUp as never,
      metering as never,
      llmCompletion,
      prompts,
      undefined,
      interview,
      undefined,
      exactAnswers as never,
      // set_list, set_test_questions and manage_team write lists and people the sandbox doesn't
      // hold: without the service they answer "unknown tool", and no case asks for them.
      undefined,
      // Good Bots phase 3: read_mistakes, by the real rules over the made-up bot.
      stores.mistakes as never,
      // Good Bots phase 3, Check mode: read_conversations over the made-up week.
      stores.check as never,
    );
    const orchestrator = new AssistantCopilotOrchestratorService(
      stores.dataSource as never,
      config,
      stores.access as never,
      stores.sessions as never,
      stores.messages as never,
      tools,
      stores.registry as never,
      metering as never,
      this.agentLlmFactory,
      llmCompletion,
      prompts,
      undefined,
      interview,
      stores.mistakes as never,
    );

    return {
      stores,
      orchestrator,
      interview,
      llmCompletion,
      costUsd: () => cost,
    };
  }
}
