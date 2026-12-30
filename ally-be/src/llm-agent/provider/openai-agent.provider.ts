import OpenAI from 'openai';
import {
  isOpenAiReasoningModel,
  modelSupportsTemperature,
} from 'src/common/util/llm-model.util';
import {
  AgentContentBlock,
  AgentEffort,
  AgentStopReason,
  AgentStreamEvent,
  AgentStreamRequest,
} from '../type/agent-llm.type';
import { flattenSystem } from '../util/agent-system.util';
import { IAgentLlmProvider } from './agent-llm-provider.interface';
import { toStrictJsonSchema } from '../util/strict-schema.util';

const STOP_REASONS: Record<string, AgentStopReason> = {
  stop: 'end_turn',
  tool_calls: 'tool_use',
  function_call: 'tool_use',
  length: 'max_tokens',
};

/** OpenAI's reasoning_effort stops at high; the harness's deeper levels map onto it. */
const openAiEffort = (effort: AgentEffort): 'low' | 'medium' | 'high' =>
  effort === 'low' || effort === 'medium' ? effort : 'high';

/**
 * From gpt-5.1 on, Chat Completions refuses function tools with any effort but "none" (400;
 * checked 29 Dec 2026 on gpt-5.4, gpt-5.4-mini, gpt-6-luna and gpt-6.1-terra), and gpt-6's own
 * default is not "none". gpt-5 and the o-series refuse "none".
 */
const TOOLS_NEED_NO_REASONING = /^(gpt-5\.\d|gpt-[6-9])/;

const reasoningEffortOf = (
  request: AgentStreamRequest,
  direct: boolean,
): { reasoning_effort?: 'none' | 'low' | 'medium' | 'high' } => {
  if (!isOpenAiReasoningModel(request.model)) return {};
  if (
    direct &&
    request.tools?.length &&
    TOOLS_NEED_NO_REASONING.test(request.model.trim().toLowerCase())
  )
    return { reasoning_effort: 'none' };
  return request.effort
    ? { reasoning_effort: openAiEffort(request.effort) }
    : {};
};

/** Accumulator for a tool call arriving in fragments across stream deltas. */
interface PartialToolCall {
  id: string;
  name: string;
  args: string;
}

/**
 * OpenAI adapter over Chat Completions.
 *
 * Two shape differences from the neutral (Anthropic) vocabulary:
 *
 * - Tool results are their own `tool` role rather than blocks inside a user
 *   turn, so one neutral user message carrying N results expands to N messages.
 * - Tool arguments are a JSON *string*, not an object, in both directions.
 *   Arguments that fail to parse are handed back as `{}` rather than throwing:
 *   a truncated turn is exactly when they don't parse, and the caller's
 *   `max_tokens` handling is what should deal with it.
 */
/**
 * MESH1: the same adapter reaching OpenRouter, which speaks Chat Completions.
 * Every per-model rule (temperature, effort) still reads our own model id; only
 * the id on the wire and the provider preferences differ.
 */
export interface OpenAiCompatibleOptions {
  /** Provider name for usage and errors (`openrouter`). */
  name: string;
  baseURL: string;
  /** Our model id as the endpoint names it (`gpt-5.4` → `openai/gpt-5.4`). */
  wireModel: (model: string) => string;
  /** Extra request fields (OpenRouter's `provider` preferences). */
  extraBody?: Record<string, unknown>;
  /** Headers on every request (OpenRouter's app name and referer). */
  defaultHeaders?: Record<string, string>;
}

export class OpenAiAgentProvider implements IAgentLlmProvider {
  readonly name: string;

  constructor(
    private readonly apiKey: string,
    private readonly clientOverride?: OpenAI,
    private readonly compatible?: OpenAiCompatibleOptions,
  ) {
    this.name = compatible?.name ?? 'openai';
  }

  async *stream(request: AgentStreamRequest): AsyncGenerator<AgentStreamEvent> {
    const client =
      this.clientOverride ??
      new OpenAI({
        apiKey: this.apiKey,
        ...(this.compatible ? { baseURL: this.compatible.baseURL } : {}),
        ...(this.compatible?.defaultHeaders
          ? { defaultHeaders: this.compatible.defaultHeaders }
          : {}),
      });

    const stream = await client.chat.completions.create(
      {
        ...(requireParameters(
          this.compatible?.extraBody,
          Boolean(
            request.outputSchema || request.jsonMode || request.tools?.length,
          ),
        ) as object),
        model: this.compatible
          ? this.compatible.wireModel(request.model)
          : request.model,
        messages: this.toOpenAiMessages(request),
        max_completion_tokens: request.maxTokens,
        ...(request.tools?.length
          ? { tools: this.toOpenAiTools(request.tools) }
          : {}),
        ...(request.tools?.length && request.forcedTool
          ? {
              tool_choice: {
                type: 'function' as const,
                function: { name: request.forcedTool },
              },
            }
          : request.tools?.length && request.toolChoice
            ? { tool_choice: request.toolChoice }
            : {}),
        ...(request.temperature !== undefined &&
        modelSupportsTemperature(request.model)
          ? { temperature: request.temperature }
          : {}),
        // The route's effort is the latency lever on a reasoning model: left
        // unset, gpt-5 reasons at medium, too slow for a live conversation.
        ...reasoningEffortOf(request, !this.compatible),
        // A real API-enforced JSON mode; nothing to fall back on in the prompt.
        ...(request.outputSchema
          ? {
              response_format: {
                type: 'json_schema' as const,
                json_schema: {
                  name: 'output',
                  // RO1 A: the strict form, the same rule ally-ai sends with.
                  schema: toStrictJsonSchema(request.outputSchema),
                  strict: true,
                },
              },
            }
          : request.jsonMode
            ? { response_format: { type: 'json_object' as const } }
            : {}),
        stream: true,
        // Without this the usage block never arrives on a streamed call and
        // every interview turn would record zero tokens.
        stream_options: { include_usage: true },
      },
      ...(request.timeoutMs !== undefined || request.signal
        ? [
            {
              ...(request.timeoutMs !== undefined
                ? { timeout: request.timeoutMs }
                : {}),
              ...(request.signal ? { signal: request.signal } : {}),
            },
          ]
        : []),
    );

    let text = '';
    let finishReason: string | undefined;
    let usage: any;
    let providerServed: string | undefined;
    // Keyed by the delta's `index`, which is the only thing tying a fragment
    // to its call — `id` and `name` arrive once, on the first fragment only.
    const toolCalls = new Map<number, PartialToolCall>();

    for await (const chunk of stream as AsyncIterable<any>) {
      if (chunk?.usage) {
        usage = chunk.usage;
      }
      if (typeof chunk?.provider === 'string') {
        providerServed = chunk.provider;
      }
      const choice = chunk?.choices?.[0];
      if (!choice) {
        continue;
      }
      if (choice.finish_reason) {
        finishReason = choice.finish_reason;
      }

      const delta = choice.delta;
      if (delta?.content) {
        text += delta.content;
        yield { type: 'text_delta', text: delta.content };
      }

      for (const fragment of delta?.tool_calls ?? []) {
        const index = fragment.index ?? 0;
        const existing = toolCalls.get(index) ?? {
          id: '',
          name: '',
          args: '',
        };
        if (fragment.id) {
          existing.id = fragment.id;
        }
        if (fragment.function?.name) {
          existing.name = fragment.function.name;
        }
        if (fragment.function?.arguments) {
          existing.args += fragment.function.arguments;
        }
        toolCalls.set(index, existing);
      }
    }

    const content: AgentContentBlock[] = [];
    if (text) {
      content.push({ type: 'text', text });
    }
    for (const call of [...toolCalls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => call)) {
      content.push({
        type: 'tool_use',
        id: call.id || `call_${call.name}_${content.length}`,
        name: call.name,
        input: parseArguments(call.args),
      });
    }

    yield {
      type: 'final',
      message: {
        content,
        stopReason: STOP_REASONS[finishReason ?? ''] ?? 'other',
        usage: {
          inputTokens: usage?.prompt_tokens ?? 0,
          outputTokens: usage?.completion_tokens ?? 0,
          cachedTokens:
            usage?.prompt_tokens_details?.cached_tokens ?? undefined,
          ...(typeof usage?.completion_tokens_details?.reasoning_tokens ===
          'number'
            ? {
                reasoningTokens:
                  usage.completion_tokens_details.reasoning_tokens,
              }
            : {}),
          ...(typeof usage?.cost === 'number' ? { costUsd: usage.cost } : {}),
          ...(providerServed ? { providerServed } : {}),
        },
      },
    };
  }

  private toOpenAiTools(
    tools: NonNullable<AgentStreamRequest['tools']>,
  ): any[] {
    return tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.input_schema,
        ...(tool.strict ? { strict: true } : {}),
      },
    }));
  }

  private toOpenAiMessages(request: AgentStreamRequest): any[] {
    const messages: any[] = [
      { role: 'system', content: flattenSystem(request.system) },
    ];

    for (const message of request.messages) {
      if (typeof message.content === 'string') {
        messages.push({ role: message.role, content: message.content });
        continue;
      }

      const blocks = message.content;
      const toolResults = blocks.filter(
        (block): block is Extract<AgentContentBlock, { type: 'tool_result' }> =>
          block.type === 'tool_result',
      );
      const text = blocks
        .filter(
          (block): block is Extract<AgentContentBlock, { type: 'text' }> =>
            block.type === 'text',
        )
        .map((block) => block.text)
        .join('\n\n');

      if (message.role === 'user') {
        // A user turn is either prose or a batch of tool results, never both.
        for (const result of toolResults) {
          messages.push({
            role: 'tool',
            tool_call_id: result.tool_use_id,
            content: result.content,
          });
        }
        if (text) {
          messages.push({ role: 'user', content: text });
        }
        continue;
      }

      const calls = blocks.filter(
        (block): block is Extract<AgentContentBlock, { type: 'tool_use' }> =>
          block.type === 'tool_use',
      );
      messages.push({
        role: 'assistant',
        // Explicitly null, not '': the API rejects an assistant turn that has
        // neither content nor tool_calls, and '' counts as neither.
        content: text || null,
        ...(calls.length
          ? {
              tool_calls: calls.map((call) => ({
                id: call.id,
                type: 'function',
                function: {
                  name: call.name,
                  arguments: JSON.stringify(call.input ?? {}),
                },
              })),
            }
          : {}),
      });
    }

    return messages;
  }
}

const parseArguments = (args: string): Record<string, any> => {
  if (!args?.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(args);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/**
 * FX20 B3 (T20-1): on OpenRouter (an `extraBody.provider` block), a call that asks for a schema,
 * JSON mode or tools also asks `require_parameters`, so only providers that honour them serve it.
 * Without it OpenRouter may pick one that ignores `response_format`, and the model writes free
 * JSON (two objects back to back: "trailing characters"). Any other extra body is unchanged.
 */
export function requireParameters(
  extraBody: Record<string, unknown> | undefined,
  structured: boolean,
): Record<string, unknown> {
  const body = extraBody ?? {};
  const provider = body.provider;
  if (!structured || !provider || typeof provider !== 'object') return body;
  return {
    ...body,
    provider: { ...(provider as object), require_parameters: true },
  };
}
