import { HUB_GOOGLE_MODELS } from 'src/product-hub/hub-models';

/**
 * Product Hub chunk 13g, piece G2: the PM Agent's LangGraph port, run in SHADOW beside the
 * TypeScript pipeline (docs/product-hub/notes/G2-PM-AGENT-PORT-NOTES.md).
 *
 * The shadow files nothing: no card, no Roadmap entry, no Hub row, no `pm_agent_*` row. It reads
 * through the shared agent gateway as agent `pm_agent_shadow` and writes only its own two tables
 * (`pm_agent_shadow_runs`, `pm_agent_shadow_evidence`). Off unless PM_AGENT_SHADOW_ENABLED=true.
 */
export const PM_SHADOW_GATEWAY_AGENT = 'pm_agent_shadow';

/**
 * Chunk 13g G6: a primary port run's recommendation copied to the Hub as a note has
 * `sourceRef = pm_port:<shadowRunId>:<n>` (a TS filing's is `pm_card:<cardId>`, G3).
 */
export const PM_PORT_NOTE_REF = 'pm_port:';

/** ally-ai's endpoint (app/api/v1/endpoints/product_pm_agent.py). */
export const PM_SHADOW_AI_PATH = '/api/v1/product-pm-agent/shadow-runs';

/** The gate tools the graph calls back (pm-agent-shadow-gateway.service.ts). */
export const PM_SHADOW_GATE_TOOLS = [
  'pm_check_candidates',
  'pm_gate_candidates',
] as const;
export const PM_SHADOW_WRITE_TOOLS = [
  'submit_shadow_result',
  'renew_token',
] as const;

/**
 * Google models only (owner, 12-10): the lanes on the Hub's drafter, the critic on a different
 * model (as the TS critic's registry row asks), the backup on Google too. The comparison judge
 * is a third model, so it is not grading its own lane's or critic's work.
 */
export const PM_SHADOW_MODELS = {
  LANE: HUB_GOOGLE_MODELS.DRAFTER,
  CRITIC: HUB_GOOGLE_MODELS.CRITIC,
  BACKUP: HUB_GOOGLE_MODELS.BACKUP,
  JUDGE: 'gemini-2.5-pro',
} as const;

/** AI task registry ids (src/llm/constants/ai-task-registry.constants.ts), one per role. */
export const PM_SHADOW_TASK_IDS = {
  LANE: 'pm-agent-shadow-lane',
  CRITIC: 'pm-agent-shadow-critic',
  COMPARE: 'pm-agent-shadow-compare',
} as const;

export const PM_SHADOW = {
  /** The scheduler's tick: look for a finished TS run with no shadow yet. */
  CRON: '0 */10 * * * *',
  /** Only TS runs that finished this recently are shadowed (the inputs must still match). */
  MAX_RUN_AGE_MS: 6 * 60 * 60 * 1000,
  /**
   * The shadow's cap: what the TS run reserved, so the two engines work to the same budget.
   * Never more than this, whatever the TS run was given.
   */
  MAX_CAP_USD: 5,
  /** A shadow still `running` after this is marked failed (the run in ally-ai died). */
  STALE_MS: 60 * 60 * 1000,
  /** ally-ai answers 202 at once; only the hand-off has to fit in this. */
  POST_TIMEOUT_MS: 30_000,
  /** Similarity at which a TS card and a shadow finding count as the same idea (code check). */
  MATCH_THRESHOLD: 0.45,
} as const;
