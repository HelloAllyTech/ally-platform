/**
 * AF1: the Copilot's new core (docs/agents-v2/AF1-LOOP-DESIGN.md). On by default since AF2's
 * switch-over (Stop 4, 23 Dec 2026): MANAGER_ENABLED=false (or 0, off) brings back the old
 * orchestrator, kept for that until a fix pass removes it.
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
  const raw = String(process.env.MANAGER_ENABLED ?? '')
    .trim()
    .toLowerCase();
  return !(raw === 'false' || raw === '0' || raw === 'off');
}

/**
 * Whether a message typed during setup is read by the one quick model call (build lane). Off by
 * default; when off, or when the call fails, the lane's word patterns read it. Read per call, so
 * a flip needs no restart.
 */
export function setupReadEnabled(): boolean {
  const raw = String(process.env.COPILOT_SETUP_READ_ENABLED ?? '')
    .trim()
    .toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'on';
}
