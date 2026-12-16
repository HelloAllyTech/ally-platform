import type {
  AgentGatewayCallRecord,
  AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';

/**
 * Chunk 13g: the generator's side of the Hub agent's gateway registration (`product_hub_agent`).
 * The gateway allows one registration per agent, so HubAgentTools serves these tools too and asks
 * this port about runs it owns: a generator token lists only these tools, a Home run's token
 * never does, so neither reaches the other's.
 */
export interface HubGeneratorGatewayPort {
  tools(): AgentGatewayTool[];
  /** True for a generator run id (a `product_hub_generation_runs` row). */
  owns(runId: string): Promise<boolean>;
  isRunning(runId: string): Promise<boolean>;
  record(runId: string, call: AgentGatewayCallRecord): Promise<void>;
}

export const HUB_GENERATOR_GATEWAY = Symbol('HUB_GENERATOR_GATEWAY');
