import type { UsageContext } from 'src/billing/context/usage-context';
import type { AgentUsage } from './agent-llm.type';

/**
 * MESH2 decision 4: one model call ally-be made itself (through `LlmCompletionService`), so the
 * billing side can charge it like ally-ai's calls. Emitted for every call; the listener decides
 * (the wallet switch, a context to bill, not the copilot, which meters itself).
 */
export const LLM_IN_PROCESS_USAGE_EVENT = 'llm.in_process_usage';

export interface InProcessLlmUsage {
  /** One id per attempt: the call log's id when the call was logged. */
  callId: string;
  taskId: string;
  provider: string;
  model: string;
  usage: AgentUsage;
  /** Who the call was for, as it stood when the call ran. */
  context: UsageContext | undefined;
  occurredAt: Date;
}
