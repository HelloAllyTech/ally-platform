import { randomUUID } from 'crypto';
import { v5 as uuidv5 } from 'uuid';
import { AiUpstreamError } from '../../ai/exception/ai-upstream.exception';
import { ErrorCode } from '../../exception/error-code.enum';
import type { AgentFailureReason, AgentRunRef } from './chatbot-engine.types';
import { AgentRuntimeUsed } from '../enum/chatbot.enum';

/**
 * The namespace Agents v2 run ids are derived under. Never change it: a run id stored on a message
 * must still be the one a redelivery of that message would derive.
 */
const AGENT_RUN_NAMESPACE = '54b53605-2385-4d61-8b44-a7fd03b0d1e9';

/**
 * The run id for one inbound message: the same provider message id always gives the same run id,
 * so an SQS redelivery that gets past dedupe reuses its run rather than starting a second one.
 * Without a provider id (Preview), every test is a fresh run.
 */
export const agentRunIdFor = (providerMessageId?: string | null): string =>
  providerMessageId
    ? uuidv5(providerMessageId, AGENT_RUN_NAMESPACE)
    : randomUUID();

/** `/agent/run` answered 200 with something that is not an answer. */
export class MalformedAgentResponseError extends Error {
  constructor() {
    super('/agent/run returned a response without an intent');
    this.name = 'MalformedAgentResponseError';
  }
}

/** Why `/agent/run` failed, as an {@link AgentFailureReason}. */
export const agentFailureReason = (error: unknown): AgentFailureReason => {
  if (error instanceof MalformedAgentResponseError) return 'malformed';
  if (error instanceof AiUpstreamError) {
    if (error.errorCode === ErrorCode.AI_SERVICE_TIMEOUT) return 'timeout';
    if (error.upstreamStatus) return `upstream_${error.upstreamStatus}`;
    return 'unavailable';
  }
  return 'unknown';
};

/**
 * MESH2: OpenRouter refused the builder's own key during the run (ally-ai answers 402
 * `own_key_refused`; no other path answers 402). The turn gets the out-of-credits notice with the
 * crisis lines, as at any cap, not the run-failed reply.
 */
export const isOwnKeyRefused = (error: unknown): boolean => {
  // The runner wraps it (`AgentRunFailedError.cause`); not imported here, to keep this file a leaf.
  const failure =
    error instanceof AiUpstreamError
      ? error
      : (error as { cause?: unknown } | null)?.cause;
  return failure instanceof AiUpstreamError && failure.upstreamStatus === 402;
};

/** The run failed and the fixed run-failed reply went out (Q3-fast: never v1). */
export const isFailedRun = (
  ref: AgentRunRef | undefined,
): ref is Extract<AgentRunRef, { runtime: AgentRuntimeUsed.V2_FAILED }> =>
  ref?.runtime === AgentRuntimeUsed.V2_FAILED;
