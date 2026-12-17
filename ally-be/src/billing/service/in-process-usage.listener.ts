import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { LoggerService } from 'src/logger/logger.service';
import {
  InProcessLlmUsage,
  LLM_IN_PROCESS_USAGE_EVENT,
} from 'src/llm-agent/type/in-process-usage.event';
import { UsageKind } from '../enum/billing.enum';
import { isSafetyCharge, walletEnabled } from './spend-caps';
import { usdMicrosOrNull, UsageEventService } from './usage-event.service';

/** A stable, positive 28-bit number from a call id (uuid). */
export const seqFor = (callId: string): number =>
  parseInt(callId.replace(/[^0-9a-f]/gi, '').slice(0, 7) || '0', 16);

/** The copilot's own calls: `AssistantCopilotMeteringService` records them already. */
const SELF_METERED = (taskId: string): boolean =>
  taskId.startsWith('assistant-copilot-') || taskId === 'copilot-eval-judge';

/**
 * MESH2 decision 4: ally-be's own model calls (setup steps, judges, summaries made here rather than
 * in ally-ai) were never charged. Behind `MESH_WALLET_ENABLED`, each is recorded as a usage event
 * under the work it belongs to (the usage context), and the ledger charges it like any other.
 * Charging only: nothing here refuses a call, so the output screen and crisis are never stopped
 * for money. Outside any context (Ally's own jobs) nothing is recorded, as today.
 */
@Injectable()
export class InProcessUsageListener {
  private readonly logger = LoggerService.getInstance(
    InProcessUsageListener.name,
  );

  constructor(private readonly usageEvents: UsageEventService) {}

  @OnEvent(LLM_IN_PROCESS_USAGE_EVENT, { async: true })
  async onUsage(call: InProcessLlmUsage): Promise<void> {
    if (!walletEnabled()) return;
    const record = InProcessUsageListener.meteredCallFor(call);
    if (!record) return;
    try {
      await this.usageEvents.record(record);
    } catch (error) {
      this.logger.error(
        `In-process usage for ${call.taskId} not recorded: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /** The usage event for one call, or null when it isn't billed here. Exported for tests. */
  static meteredCallFor(
    call: InProcessLlmUsage,
  ): Parameters<UsageEventService['record']>[0] | null {
    const ctx = call.context;
    if (!ctx || SELF_METERED(call.taskId)) return null;
    if (!ctx.chatbotId && !ctx.draftId && !ctx.creatorUserId) return null;
    const allyPaid = Boolean(ctx.allyPaidKind);
    const kind: UsageKind =
      ctx.allyPaidKind ??
      (isSafetyCharge(ctx.runKind, call.taskId)
        ? ctx.blockedTurn
          ? UsageKind.CRISIS_CHECK_BLOCKED
          : UsageKind.CRISIS_CHECK
        : ctx.runKind);
    return {
      // Under the work's run, so its reservation settles the charge; step -1 (ally-ai counts from
      // 0) and a seq from the call id keep the (run, kind, step, seq) key one per call.
      runId: ctx.runId ?? `llm:${call.callId}`,
      step: ctx.runId ? -1 : 0,
      seq: ctx.runId ? seqFor(call.callId) : 0,
      kind,
      channel: ctx.channel,
      chatbotId: ctx.chatbotId ?? null,
      draftId: ctx.draftId ?? null,
      creatorUserId: allyPaid ? null : (ctx.creatorUserId ?? null),
      conversationId: ctx.conversationId ?? null,
      payerAccountId: allyPaid ? null : (ctx.payerAccountId ?? null),
      endPersonId: ctx.endPersonId ?? null,
      provider: call.provider,
      model: call.model,
      inputTokens: call.usage.inputTokens ?? 0,
      cachedTokens: call.usage.cachedTokens ?? 0,
      outputTokens: call.usage.outputTokens ?? 0,
      task: call.taskId,
      detail: { task: call.taskId, source: 'ally-be' },
      modelCallId: call.usage.modelCallId ?? null,
      keySource: call.usage.keySource ?? null,
      reportedCostMicros: usdMicrosOrNull(call.usage.costUsd),
      occurredAt: call.occurredAt,
    };
  }
}
