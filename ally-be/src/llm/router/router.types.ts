/**
 * MESH1: the model router's shared vocabulary.
 *
 * The router decides HOW a Good Bots model call is reached: on OpenRouter (the
 * standard path), or straight to the vendor (the emergency switch, the crisis
 * fallback, and the kinds OpenRouter doesn't carry for us yet). It never changes
 * WHAT the call asks; effort, temperature and the prompt pass through as today.
 * See `docs/agents-v2/chunk-mesh1.md`.
 */

/** A bot's privacy level: which providers may see its calls. */
export enum PrivacyLevel {
  /** Zero data retention only. OpenAI models are served by Azure. */
  STRICT = 'strict',
  /** Providers may keep data briefly for abuse checks, never train on it. */
  STANDARD = 'standard',
  /** Any provider, after the builder accepts a warning (MESH2's screen). */
  OPEN = 'open',
}

/** How a bot picks its models. */
export interface ModelChoice {
  /** `standard`: Ally's model per job. `own`: the builder's, per job, from the allowlist. */
  mode: 'standard' | 'own';
  /** For `own`: model id per job id. A job left out uses the standard model. */
  jobs?: Record<string, string>;
}

export const STANDARD_MODEL_CHOICE: ModelChoice = { mode: 'standard' };

/** How a call was actually reached; written to the call log. */
export enum RouteTaken {
  /** OpenRouter, Ally's key. The standard path once a job is switched on. */
  OPENROUTER = 'openrouter',
  /** Today's vendor path: the router is off, or the job isn't switched on yet. */
  DIRECT = 'direct',
  /** The Ally admin emergency switch sent it straight to the vendor. */
  EMERGENCY_DIRECT = 'emergency_direct',
  /** A crisis job whose OpenRouter attempt failed or was slow went to OpenAI direct. */
  CRISIS_DIRECT_FALLBACK = 'crisis_direct_fallback',
}

export type RouterJobKind = 'completion' | 'embedding' | 'transcription';

/** Where the job's call is made. */
export type RouterRuntime = 'ally-be' | 'ally-ai';

/** One row of the router table. `id` is the AI task registry row id. */
export interface RouterJob {
  id: string;
  runtime: RouterRuntime;
  kind: RouterJobKind;
  /**
   * The usage label the runtime records (`llm_usage.task`). ally-ai finds a
   * call's job by it, so it must be unique among the ally-ai rows.
   */
  task: string | null;
  /**
   * `openrouter` once switched on; `direct` for the kinds that stay with their
   * vendor in MESH1 (embeddings, Sarvam voice notes).
   */
  path: 'openrouter' | 'direct';
  /**
   * Ally's standard model for the job, or null to keep today's resolution
   * (request, prompt row, tier or settings). Null everywhere until Stop 2
   * approves a default per job: no default changes before then.
   */
  model: string | null;
  /** The model tried once after a failure, at the same privacy level. Null: today's fallback. */
  fallbackModel: string | null;
  /** A crisis job: keyword rules, the 6 s budget and the hedge stay in ally-be. */
  crisis?: boolean;
  /** A safety job: a builder can never choose its model (plan rule 2). */
  safety?: boolean;
  /** Its output is stored and compared over time, so it fails instead of falling back. */
  neverFallback?: boolean;
  /**
   * Crisis jobs only: start OpenAI direct alongside OpenRouter if OpenRouter
   * hasn't answered after this long, and take the first good answer.
   */
  directHedgeAfterMs?: number;
  /** How many of yesterday's calls the nightly judge grades. 0: never judged. */
  judgeSample: number;
}

/** The bot settings the router obeys, as ally-be sends them to ally-ai. */
export interface RouteTicket {
  /** Ticket format version, so ally-ai can refuse one it doesn't understand. */
  v: 1;
  privacy: PrivacyLevel;
  /**
   * RO1 G (M12-8): ally-be's `MODEL_ROUTER_ENABLED` (with a key): the one router switch.
   * ally-ai follows it unless its own `MODEL_ROUTER__ENABLED` is set.
   */
  on?: true;
  /** Resolved own models, by job id. Only the builder's own choices; never crisis or safety jobs. */
  models?: Record<string, string>;
  /** The emergency switch: everything direct. */
  direct?: boolean;
  /** Jobs switched on for OpenRouter (empty when the router is off). */
  jobs: string[];
  /** Models the router must not send (OpenRouter ids): past their date. */
  expired?: string[];
  /** For a Strict bot: models with no zero-retention provider left. */
  noStrict?: string[];
  /**
   * RO1 D, a Strict bot only: OpenRouter model id → the provider tags a call to it is pinned to
   * (`provider.only`). A model not listed never goes through OpenRouter at Strict.
   */
  strictProviders?: Record<string, string[]>;
  /**
   * Models Assistants admin set for switched-on ally-ai jobs (OpenRouter ids). A job left
   * out keeps the code's row. Never crisis or safety jobs.
   */
  table?: Record<
    string,
    { model?: string | null; fallbackModel?: string | null }
  >;
  language?: string | null;
  template?: string | null;
  /**
   * A test bench run (Good Bots admin → Models & routing → Test bench). ally-ai routes `jobs`
   * even with its switch off, and tags the run's calls with `benchRun`. Never live traffic.
   */
  bench?: true;
  /** Bench only: `openrouter/auto` as the challenger. */
  benchModel?: string;
  /** MESH5: a per-model test bench run's one model (never for crisis or safety jobs). */
  benchOneModel?: string;
  /** Bench only: the run id, for the call log. */
  benchRun?: string;
  /**
   * MESH2: the account paying with its own OpenRouter key. An opaque reference: ally-ai fetches
   * that account's key from `GET v1/internal/model-router/key?ref=…` (service key). Never a key.
   */
  keyRef?: string;
  /**
   * MESH2: the jobs that run on the `keyRef` account's key. Only builder-choosable jobs: crisis
   * and safety jobs are never listed, and run on Ally's key (decision 1).
   */
  ownJobs?: string[];
  /**
   * MESH3: the recipe's part models, by part ref (`recipe-resolve.ts`). ally-ai uses one for a call
   * only while that part leads the turn, as code decides from the run's state. Only builder-
   * choosable jobs; never crisis or safety.
   */
  parts?: Record<string, { model: string; when: 'always' | 'hard' | 'asked' }>;
  /**
   * MESH3: safety models Ally staff set through the guarded path (a passing crisis suite in every
   * language), by safety job id. Never a builder's: they run on Ally's key, Ally pays.
   */
  safety?: Record<string, string>;
}
