import { Injectable } from '@nestjs/common';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import {
  AgentLlmProviderFactory,
  normaliseAgentProvider,
  providerForModel,
} from 'src/llm-agent/service/agent-llm.factory';
import {
  AgentLoopEvent,
  AgentLoopRequest,
  AgentLoopResult,
  AgentLoopTarget,
  AgentLoopToolOutcome,
  AgentToolLoop,
} from 'src/llm-agent/runtime/agent-tool-loop';
import { actualCallUsd, estimateCallMaxUsd } from './manual-run-ledger';
import {
  MANUAL_LOOP_GUARD,
  MANUAL_TOOL_FAILURE_SENTENCES,
} from '../constants/manual-agent.constants';

/** Which model serves a loop, and where a failing provider may retry. */
export type ManualTarget = AgentLoopTarget;
/** What a tool hands back: the model's text, the user's one-line summary, and whether it worked. */
export type ManualToolOutcome = AgentLoopToolOutcome;
export type ManualLoopEvent = AgentLoopEvent;
export type ManualLoopResult = AgentLoopResult;
export type ManualLoopRequest = AgentLoopRequest;

const CLOSING_NOTE =
  'You have used all the lookups for this turn. Answer now from what you have found, and say ' +
  'plainly if anything is still unchecked.';

/**
 * The ONE tool loop the Product Manual's chat agent and weekly agent share (parameterised by system
 * prompt, tools, model task, iteration cap and usage label). Since the Strategy Agent (2026-12-04)
 * the loop itself lives in `src/llm-agent/runtime/agent-tool-loop.ts`; this class supplies the
 * manual's guard, sentences, pricing and usage label, and resolves the manual's model target.
 */
@Injectable()
export class ManualAgentCore extends AgentToolLoop {
  constructor(
    private readonly resolver: LlmTargetResolverService,
    factory: AgentLlmProviderFactory,
    llmUsage: LlmUsageService,
  ) {
    super(factory, llmUsage, {
      logTag: 'PRODUCT_MANUAL',
      feature: 'product-manual',
      guard: MANUAL_LOOP_GUARD,
      sentences: MANUAL_TOOL_FAILURE_SENTENCES,
      closingNote: CLOSING_NOTE,
      estimateCallMaxUsd,
      actualCallUsd,
    });
  }

  /**
   * Tier REASONING through the resolver (an explicit override, else the tier). The provider follows
   * from the model id when none is named. A provider with no key here falls to the tier model.
   */
  async resolveTarget(
    taskId: string,
    tier: LlmModelTier = LlmModelTier.REASONING,
  ): Promise<ManualTarget> {
    const resolved = await this.resolver.resolve({ taskId, tier });
    const tierModel = resolved.tierModel;
    const tierProvider = providerForModel(tierModel) ?? 'openai';
    const provider =
      normaliseAgentProvider(resolved.provider) ??
      providerForModel(resolved.model);
    const fallback =
      resolved.fallbackEnabled &&
      tierModel !== resolved.model &&
      this.factory.isConfigured(tierProvider)
        ? { provider: tierProvider, model: tierModel }
        : undefined;
    if (provider && this.factory.isConfigured(provider)) {
      return { provider, model: resolved.model, fallback };
    }
    if (this.factory.isConfigured(tierProvider)) {
      return { provider: tierProvider, model: tierModel };
    }
    throw new Error(
      `No provider key for ${resolved.model} or the tier model ${tierModel}.`,
    );
  }
}
