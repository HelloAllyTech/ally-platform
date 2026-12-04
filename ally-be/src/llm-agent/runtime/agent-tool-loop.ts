import { LoggerService } from 'src/logger/logger.service';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { AgentLlmProviderFactory } from 'src/llm-agent/service/agent-llm.factory';
import {
  AgentContentBlock,
  AgentMessage,
  AgentServerTool,
  AgentSystemBlock,
  AgentToolDefinition,
  AgentTurnResult,
} from 'src/llm-agent/type/agent-llm.type';

export interface AgentReservation {
  id: number;
  maxUsd: number;
}

/** What the loop needs from a ledger: reserve-before-spend. Chat turns run without one. */
export interface AgentSpendGate {
  reserve(maxUsd: number): AgentReservation | null;
  settle(reservation: AgentReservation, actualUsd: number): void;
  release(reservation: AgentReservation): void;
}

/** What differs between the agents that share this loop. */
export interface AgentToolLoopOptions {
  /** Prefix of every log line, e.g. PRODUCT_MANUAL. */
  logTag: string;
  /** `metadata.feature` on every llm_usage row. */
  feature: string;
  guard: {
    FAILURES_BEFORE_WITHHOLD: number;
    REPEAT_ERROR: string;
    WITHHELD_ERROR: string;
  };
  /** One-line summaries the activity feed shows when a tool is refused or throws. */
  sentences: { withheld: string; repeated: string; threw: string };
  /** Appended to the last tool results when a closing pass follows. */
  closingNote: string;
  /** Worst-case cost of a call, reserved before it runs. */
  estimateCallMaxUsd(
    model: string,
    inputChars: number,
    maxTokens: number,
  ): number;
  /** What a finished call cost. */
  actualCallUsd(
    model: string,
    inputTokens: number,
    outputTokens: number,
    cachedTokens?: number,
  ): number;
}

/** Which model serves a loop, and where a failing provider may retry. */
export interface AgentLoopTarget {
  provider: string;
  model: string;
  fallback?: { provider: string; model: string };
}

/** What a tool hands back: the model's text, the user's one-line summary, and whether it worked. */
export interface AgentLoopToolOutcome {
  modelResult: string;
  summary: string;
  ok: boolean;
}

export type AgentLoopEvent =
  | { type: 'text'; text: string }
  | {
      type: 'tool_start';
      id: string;
      toolUseId: string;
      name: string;
      input: Record<string, any>;
      label: string;
    }
  | {
      type: 'tool_done';
      id: string;
      toolUseId: string;
      name: string;
      input: Record<string, any>;
      outcome: AgentLoopToolOutcome;
    };

export type AgentLoopStatus =
  /** The model answered without asking for another tool. */
  | 'done'
  /** The iteration cap was reached with the model still asking for tools. */
  | 'iteration_cap'
  /** The caller's signal fired (client gone, run cancelled). */
  | 'aborted'
  /** The spend gate refused the next call. */
  | 'budget'
  /** The provider failed on the primary and (if any) the fallback model. */
  | 'provider_failed';

export interface AgentLoopResult {
  status: AgentLoopStatus;
  /** Every text block the model wrote, in order: what the user saw streamed. */
  text: string;
  iterations: number;
  costUsd: number;
  error?: string;
}

export interface AgentLoopRequest {
  /** AI task registry id: logged on each usage row. */
  taskId: string;
  usageTask: LlmTask;
  target: AgentLoopTarget;
  system: AgentSystemBlock[];
  messages: AgentMessage[];
  tools: AgentToolDefinition[];
  maxIterations: number;
  maxTokens: number;
  timeoutMs: number;
  /**
   * When the cap is reached with tools still wanted, run one more pass that may not call tools
   * (`toolChoice: 'none'`, tools kept so the cached prefix holds), so a chat turn always ends in
   * an answer. The weekly agent leaves it off: a work item that ran out of iterations just stops.
   */
  closingPass?: boolean;
  execute(
    name: string,
    input: Record<string, any>,
  ): Promise<AgentLoopToolOutcome>;
  describe(name: string, input: Record<string, any>): string;
  /** Merged into each llm_usage row's metadata (feature, conversationId | runId, userId …). */
  metadata: Record<string, unknown>;
  /** Reserve-before-spend; absent for chat turns. */
  gate?: AgentSpendGate;
  signal?: AbortSignal;
  /**
   * Provider-run tools (e.g. Anthropic's web search) passed through to the provider as-is. They
   * run on the provider's side: no tool_use reaches `execute`.
   */
  serverTools?: AgentServerTool[];
}

export const loopChars = (value: unknown): number => {
  try {
    return JSON.stringify(value ?? '').length;
  } catch {
    return 0;
  }
};

type ToolUse = Extract<AgentContentBlock, { type: 'tool_use' }>;

/**
 * The shared tool loop (docs/strategy-agent/spec.md §10), generalised from the Product Manual's
 * loop, which now runs on it unchanged (ManualAgentCore). Parameterised by system prompt, tools,
 * model task, iteration cap, usage label and the options above.
 *
 * Per pass: optionally reserve the call's worst case on the spend gate (no reservation, no call),
 * stream the pass, record one `llm_usage` row, settle the reservation. Tool calls in one pass run
 * together and are answered together in ONE user message of tool_result blocks. A tool never
 * throws into the model: executors return `{ok:false,error}`, and a throw is caught and turned
 * into one here as a last resort. A provider failure retries the same pass once on the fallback
 * model, provided no text of that pass reached the user yet.
 */
export class AgentToolLoop {
  protected readonly logger: LoggerService;

  constructor(
    protected readonly factory: AgentLlmProviderFactory,
    protected readonly llmUsage: LlmUsageService,
    protected readonly options: AgentToolLoopOptions,
  ) {
    this.logger = LoggerService.getInstance(`AgentToolLoop:${options.logTag}`);
  }

  async *run(
    request: AgentLoopRequest,
  ): AsyncGenerator<AgentLoopEvent, AgentLoopResult> {
    const messages: AgentMessage[] = [...request.messages];
    let target: { provider: string; model: string } = request.target;
    let fallbackUsed = !request.target.fallback;
    let text = '';
    let costUsd = 0;
    let iterations = 0;
    let retriedInvalid = false;
    const maxPasses = request.maxIterations + (request.closingPass ? 1 : 0);
    // The anti-loop guard: a call that failed is not run again with the same input, and a tool
    // that has failed this.options.guard.FAILURES_BEFORE_WITHHOLD times is refused for the rest of
    // the run. Refused, not removed from the tool list: removing a definition mid-turn changes the
    // request prefix, which invalidates the cache and earlier thinking blocks.
    const failedCalls = new Set<string>();
    const failuresByTool = new Map<string, number>();

    while (iterations < maxPasses) {
      if (request.signal?.aborted) {
        return { status: 'aborted', text, iterations, costUsd };
      }
      const closing = iterations >= request.maxIterations;
      iterations += 1;

      let turn: AgentTurnResult | null = null;
      for (;;) {
        const pass = yield* this.pass(request, target, messages, {
          iteration: iterations,
          closing,
        });
        if (pass.status === 'ok') {
          turn = pass.turn;
          text += pass.text;
          costUsd += pass.costUsd;
          break;
        }
        if (pass.status === 'budget') {
          text += pass.text;
          return { status: 'budget', text, iterations, costUsd };
        }
        if (pass.status === 'aborted') {
          text += pass.text;
          return { status: 'aborted', text, iterations, costUsd };
        }
        // Failed. Retry once on the fallback, unless the user already saw part of this pass.
        if (!fallbackUsed && !pass.text && request.target.fallback) {
          fallbackUsed = true;
          this.logger.warn(
            `[${this.options.logTag}] ${request.taskId} on ${target.model} failed (${pass.error}); retrying on ${request.target.fallback.model}.`,
          );
          target = request.target.fallback;
          continue;
        }
        text += pass.text;
        return {
          status: 'provider_failed',
          text,
          iterations,
          costUsd,
          error: pass.error,
        };
      }

      if (turn.stopReason === 'invalid_tool_call' && !retriedInvalid) {
        // Transient on some providers; the same request usually succeeds. Counts as a pass.
        retriedInvalid = true;
        continue;
      }
      if (turn.stopReason === 'pause_turn') {
        messages.push({ role: 'assistant', content: turn.content });
        continue;
      }

      // A pass cut off at max_tokens may end in a half-written tool call: nothing in it is run.
      const toolUses: ToolUse[] =
        turn.stopReason === 'max_tokens' || closing
          ? []
          : turn.content.filter((b): b is ToolUse => b.type === 'tool_use');
      if (!toolUses.length) {
        const askedForTools = turn.content.some((b) => b.type === 'tool_use');
        return {
          status: closing && askedForTools ? 'iteration_cap' : 'done',
          text,
          iterations,
          costUsd,
        };
      }

      const started = toolUses.map((use, index) => ({
        use,
        id: `${use.id || 'tool'}:${iterations}:${index}`,
        label: safe(
          () => request.describe(use.name, use.input ?? {}),
          use.name,
        ),
      }));
      for (const { use, id, label } of started) {
        yield {
          type: 'tool_start',
          id,
          toolUseId: use.id,
          name: use.name,
          input: use.input ?? {},
          label,
        };
      }
      const outcomes = await Promise.all(
        started.map(({ use }) => {
          if (
            (failuresByTool.get(use.name) ?? 0) >=
            this.options.guard.FAILURES_BEFORE_WITHHOLD
          ) {
            return Promise.resolve(
              refusal(
                this.options.guard.WITHHELD_ERROR,
                this.options.sentences.withheld,
              ),
            );
          }
          if (failedCalls.has(callKey(use))) {
            return Promise.resolve(
              refusal(
                this.options.guard.REPEAT_ERROR,
                this.options.sentences.repeated,
              ),
            );
          }
          return this.executeSafely(request, use);
        }),
      );
      for (const [index, { use }] of started.entries()) {
        if (outcomes[index].ok) continue;
        failedCalls.add(callKey(use));
        failuresByTool.set(use.name, (failuresByTool.get(use.name) ?? 0) + 1);
      }
      for (const [index, { use, id }] of started.entries()) {
        yield {
          type: 'tool_done',
          id,
          toolUseId: use.id,
          name: use.name,
          input: use.input ?? {},
          outcome: outcomes[index],
        };
      }

      messages.push({ role: 'assistant', content: turn.content });
      const results: AgentContentBlock[] = started.map(({ use }, index) => ({
        type: 'tool_result' as const,
        tool_use_id: use.id,
        content: outcomes[index].modelResult,
        ...(outcomes[index].ok ? {} : { is_error: true }),
      }));
      if (request.closingPass && iterations >= request.maxIterations) {
        results.push({ type: 'text', text: this.options.closingNote });
      }
      messages.push({ role: 'user', content: results });
    }

    return { status: 'iteration_cap', text, iterations, costUsd };
  }

  private async executeSafely(
    request: AgentLoopRequest,
    use: ToolUse,
  ): Promise<AgentLoopToolOutcome> {
    try {
      return await request.execute(use.name, use.input ?? {});
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[${this.options.logTag}] Tool ${use.name} threw (caught): ${message}`,
      );
      return {
        modelResult: JSON.stringify({ ok: false, error: message }),
        summary: this.options.sentences.threw,
        ok: false,
      };
    }
  }

  /** One model pass: reserve, stream (text out as it arrives), record usage, settle. */
  private async *pass(
    request: AgentLoopRequest,
    target: { provider: string; model: string },
    messages: AgentMessage[],
    pass: { iteration: number; closing: boolean },
  ): AsyncGenerator<
    AgentLoopEvent,
    | { status: 'ok'; turn: AgentTurnResult; text: string; costUsd: number }
    | { status: 'budget'; text: string }
    | { status: 'aborted'; text: string }
    | { status: 'failed'; text: string; error: string }
  > {
    const reservation = request.gate
      ? request.gate.reserve(
          this.options.estimateCallMaxUsd(
            target.model,
            loopChars(request.system) +
              loopChars(messages) +
              loopChars(request.tools),
            request.maxTokens,
          ),
        )
      : null;
    if (request.gate && !reservation) return { status: 'budget', text: '' };

    let text = '';
    let turn: AgentTurnResult | null = null;
    try {
      const provider = this.factory.create(target.provider, target.model);
      for await (const event of provider.stream({
        model: target.model,
        system: request.system,
        messages,
        maxTokens: request.maxTokens,
        timeoutMs: request.timeoutMs,
        ...(request.tools.length ? { tools: request.tools } : {}),
        ...(request.serverTools?.length
          ? { serverTools: request.serverTools }
          : {}),
        ...(pass.closing && request.tools.length
          ? { toolChoice: 'none' as const }
          : {}),
        ...(request.signal ? { signal: request.signal } : {}),
      })) {
        if (event.type === 'text_delta') {
          text += event.text;
          yield { type: 'text', text: event.text };
        } else if (event.type === 'final') {
          turn = event.message;
        }
      }
      if (!turn) throw new Error(`${target.model} returned no response`);
    } catch (error) {
      if (reservation) request.gate!.release(reservation);
      if (request.signal?.aborted) return { status: 'aborted', text };
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[${this.options.logTag}] ${request.taskId} pass ${pass.iteration} on ${target.model} failed: ${message}`,
      );
      return { status: 'failed', text, error: message };
    }

    const costUsd = this.options.actualCallUsd(
      target.model,
      turn.usage.inputTokens,
      turn.usage.outputTokens,
      turn.usage.cachedTokens ?? 0,
    );
    if (reservation) request.gate!.settle(reservation, costUsd);
    void this.llmUsage.record({
      provider: target.provider,
      model: target.model,
      task: request.usageTask,
      promptTokens: turn.usage.inputTokens,
      completionTokens: turn.usage.outputTokens,
      totalTokens: turn.usage.inputTokens + turn.usage.outputTokens,
      cachedTokens: turn.usage.cachedTokens,
      cacheCreationTokens: turn.usage.cacheCreationTokens,
      metadata: {
        feature: this.options.feature,
        aiTaskId: request.taskId,
        ...request.metadata,
        iteration: pass.iteration,
      },
    });
    return { status: 'ok', turn, text, costUsd };
  }
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

const refusal = (error: string, summary: string): AgentLoopToolOutcome => ({
  modelResult: JSON.stringify({ ok: false, error }),
  summary,
  ok: false,
});

/** Tool name + its input with keys sorted and strings trimmed, lower-cased and squashed. */
export function callKey(use: { name: string; input?: unknown }): string {
  return `${use.name}:${JSON.stringify(normaliseInput(use.input ?? {}))}`;
}

function normaliseInput(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim().toLowerCase().replace(/\s+/g, ' ');
  }
  if (Array.isArray(value)) return value.map(normaliseInput);
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = normaliseInput((value as Record<string, unknown>)[key]);
        return acc;
      }, {});
  }
  return value;
}
