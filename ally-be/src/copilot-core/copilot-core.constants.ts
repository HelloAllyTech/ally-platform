/**
 * AF1: the Copilot's new core (docs/agents-v2/AF1-LOOP-DESIGN.md). Off by default: with
 * MANAGER_ENABLED unset or false, today's orchestrator runs unchanged and nothing here is reached.
 */
export const COPILOT_CORE = {
  /** The name the core's writes are kept under in `agent_gateway_calls` (idempotency). */
  CALL_STORE_AGENT: 'copilot',
  /** The run token's `kind`; no other gateway's token verifies here. */
  TOKEN_KIND: 'copilot_run',
  /** The label the run token's secret is derived under (`deriveGatewaySecret`). */
  SECRET_LABEL: 'copilot-core-run-v1',
  /** A run token lives at most 15 minutes; each resume gets a fresh one. */
  TOKEN_TTL_S: 15 * 60,
  /** ally-ai's routes. */
  AI_RUNS_PATH: '/api/v1/copilot/runs',
  AI_RESUME_PATH: '/api/v1/copilot/resume',
  AI_RELANGUAGE_PATH: '/api/v1/copilot/relanguage',
  AI_TIMEOUT_MS: 120_000,
  /** The most a tool result may carry back to ally-ai, in characters of JSON. */
  MAX_RESULT_CHARS: 12_000,
} as const;

/** Whether the new core runs the Copilot's turns. Read per call, so a flip needs no restart. */
export function managerEnabled(): boolean {
  return (
    String(process.env.MANAGER_ENABLED ?? 'false')
      .trim()
      .toLowerCase() === 'true'
  );
}
