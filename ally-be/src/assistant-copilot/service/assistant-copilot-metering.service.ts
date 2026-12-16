import { Injectable, Optional } from '@nestjs/common';
import { LimitsService } from 'src/billing/service/limits.service';
import {
  UsageEventService,
  usdMicrosOrNull,
} from 'src/billing/service/usage-event.service';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { AgentUsage } from 'src/llm-agent/type/agent-llm.type';
import { LoggerService } from 'src/logger/logger.service';

/** One model pass, as the copilot records it. */
export interface CopilotPass {
  chatbotId: string;
  /** The assistant's creator: their plan and credits pay (CR1). */
  creatorUserId: number | null;
  /** The turn's id (the assistant message row): one run per turn. */
  runId: string;
  /** The pass within the run; side calls (Researcher, summary) take their own `seq`. */
  step: number;
  seq?: number;
  provider: string;
  model: string;
  usage: AgentUsage | undefined;
  /** The AI task registry id. */
  taskId: string;
  llmTask: LlmTask;
  /** The call went through LlmCompletionService, which already wrote its llm_usage row. */
  analyticsRecorded?: boolean;
}

/**
 * Credits for the copilot (X3, D3). Direct ally-be agent calls never reached the credits
 * ledger, because the ledger is fed by ally-ai's usage messages. The copilot records its own
 * usage: one `usage_events` row per model pass, under the existing `change_by_chat` kind, on
 * the owner channel, attributed to the assistant and its creator. The ledger's listener charges
 * it from the builder's free balance, like every other owner-side run.
 *
 * Before each turn the owner-run gate (`LimitsService.assertOwnerRun`, which is the credits gate
 * when credits are on) refuses a turn with no credits, before any model call.
 */
@Injectable()
export class AssistantCopilotMeteringService {
  private readonly logger = LoggerService.getInstance(
    AssistantCopilotMeteringService.name,
  );

  constructor(
    private readonly usageEvents: UsageEventService,
    @Optional() private readonly limits?: LimitsService,
    @Optional() private readonly llmUsage?: LlmUsageService,
  ) {}

  /** Throws the gate's own 402/403 (credits required, plan's runs used up). */
  async assertCanRun(
    chatbotId: string,
    creatorUserId: number | null,
    runId: string,
  ): Promise<void> {
    await this.limits?.assertOwnerRun(
      creatorUserId,
      `assistant_copilot:${chatbotId}:${runId}`,
      'change_by_chat',
    );
  }

  /** One pass, recorded twice: the credits ledger and the LLM usage analytics. Never throws. */
  async record(pass: CopilotPass): Promise<void> {
    const input = pass.usage?.inputTokens ?? 0;
    const output = pass.usage?.outputTokens ?? 0;
    try {
      await this.usageEvents.record({
        runId: `assistant_copilot:${pass.runId}`,
        kind: UsageKind.CHANGE_BY_CHAT,
        channel: UsageChannel.OWNER,
        step: pass.step,
        seq: pass.seq ?? 0,
        chatbotId: pass.chatbotId,
        creatorUserId: pass.creatorUserId,
        provider: pass.provider,
        model: pass.model,
        inputTokens: input,
        cachedTokens: pass.usage?.cachedTokens ?? 0,
        outputTokens: output,
        task: pass.taskId,
        detail: { task: pass.taskId },
        // MESH2: the same id as the call-log row, whose key paid, and OpenRouter's own cost.
        modelCallId: pass.usage?.modelCallId ?? null,
        keySource: pass.usage?.keySource ?? null,
        reportedCostMicros: usdMicrosOrNull(pass.usage?.costUsd),
      });
    } catch (error) {
      this.logger.error(
        `Copilot usage for ${pass.chatbotId} not recorded (${pass.taskId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    if (pass.analyticsRecorded) return;
    void this.llmUsage
      ?.record({
        provider: pass.provider,
        model: pass.model,
        task: pass.llmTask,
        promptTokens: input,
        completionTokens: output,
        totalTokens: input + output,
        cachedTokens: pass.usage?.cachedTokens ?? undefined,
        cacheCreationTokens: pass.usage?.cacheCreationTokens ?? undefined,
        metadata: {
          chatbotId: pass.chatbotId,
          runId: pass.runId,
          step: pass.step,
          aiTaskId: pass.taskId,
        },
      })
      ?.catch?.(() => undefined);
  }
}
