/**
 * The shared agent gateway (docs/strategy-agent/port-langgraph.md §3): one ally-be route that an
 * agent running in ally-ai calls to read Ally's data or write to its own tables. Each agent
 * registers its tools, its run check, its fence and its call log here; the gateway itself knows
 * nothing about any one agent.
 */

/** What a run token says: which agent, which of its runs, and which tools that run may call. */
export interface AgentGatewayClaims {
  kind: 'agent_gateway_run';
  /** The registered agent, e.g. `strategy_agent`. */
  agent: string;
  /** The agent's own run id (for the Strategy Agent, a `strategy_runs` id). */
  runId: string;
  tools: string[];
  exp: number;
}

/** What a tool sees of the call: never a user, only the token's agent and run. */
export interface AgentGatewayCallContext {
  agent: string;
  runId: string;
  tool: string;
}

/** One tool behind the gateway. `run` returns the tool's result, a failure, or throws a refusal. */
export interface AgentGatewayTool {
  name: string;
  /** Reads never change a row; writes change only the agent's own tables. */
  kind: 'read' | 'write';
  run(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>>;
}

/** How one call ended, for the agent's own step records. Inputs and results are never logged. */
export interface AgentGatewayCallRecord {
  tool: string;
  kind: 'read' | 'write' | 'unknown';
  outcome: 'ok' | 'failed' | 'refused';
  /** The refusal or failure reason, already fenced. */
  reason?: string;
  ms: number;
}

/** One agent's registration: everything the gateway needs to serve it. */
export interface AgentGatewayAgent {
  /** The token's `agent` claim. */
  agent: string;
  tools: readonly AgentGatewayTool[];
  /** True while the run exists and is running: the gateway refuses every other call. */
  isRunning(runId: string): Promise<boolean>;
  /** The agent's data fence over every answer (e.g. scrub contact details and secrets). */
  fence<T>(value: T): T;
  /** Write one call to the run's step records. A failure here never fails the call. */
  record(runId: string, call: AgentGatewayCallRecord): Promise<void>;
}

/**
 * A tool's way to refuse (rule 3 and the like): the gateway answers `{ refused, ...extra }` and
 * logs it on the run, never a thrown HTTP error.
 */
export class AgentGatewayRefusal extends Error {
  constructor(
    readonly reason: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(reason);
    this.name = 'AgentGatewayRefusal';
  }
}

/** Refusal reasons the gateway itself gives (a tool adds its own). */
export const GATEWAY_REFUSALS = {
  UNKNOWN_TOOL: 'unknown_tool',
  NOT_IN_TOKEN: 'not_in_token',
  RUN_NOT_RUNNING: 'run_not_running',
  /** The same call id is being written right now (a duplicate in flight). */
  CALL_IN_PROGRESS: 'call_in_progress',
} as const;
