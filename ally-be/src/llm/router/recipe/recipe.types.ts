/**
 * MESH3: the recipe. A model, limits and a cost for each part of a bot (`docs/agents-v2/chunk-mesh3.md`,
 * `MESH3-STEP0.md` §2).
 *
 * The recipe is the TE1 bot document's own parts with an optional `ai` setting each, stored as one map
 * keyed by part (`chatbots.recipe`, `assistant_templates.manifest.recipe`). A part kind RL1, PR1 or FL1
 * adds later gets settings by its key, with no migration.
 *
 * Safety sits outside it. No part key can reach a crisis or safety job: the crisis classifier and the
 * reply check run on Ally's key, Ally pays, and only Ally staff change their model, through the guarded
 * path (`safety-model.service.ts`), which is the only writer of `safety`.
 */

/** The part kinds of today's bot document (`Blueprint`), plus the bot-wide settings that have a call. */
export const PART_KINDS = [
  'knowledge',
  'tables',
  'procedures',
  'sentences',
  'memory',
  'settings',
] as const;
export type PartKind = (typeof PART_KINDS)[number];

/**
 * `<kind>` or `<kind>:<id>`: `knowledge`, `memory`, `tables:volunteer_shifts`, `procedures:session`,
 * `sentences:<key>`, `settings:translation`. Any kind added to the document later is keyed the same way.
 */
export type PartRef = string;

/** When a part's own model writes the turn it leads. */
export type PartWhen = 'always' | 'hard' | 'asked';
export const PART_WHEN: readonly PartWhen[] = ['always', 'hard', 'asked'];

/** One part's settings. Every field is optional: absent means "Uses the bot's default". */
export interface PartAi {
  /** OpenRouter id from the allowlist. */
  model?: string;
  when?: PartWhen;
  /** Tool steps while this part leads. Lowers the run's caps, never raises them. */
  steps?: number;
}

/** The bot's own limits (Settings → AI and costs keeps the default model and privacy). */
export interface BotLimits {
  /** The reply time limit, in seconds. Lowers the channel's cap, never raises it. */
  time_s?: number;
  /** Tool steps per reply. Lowers the run's caps, never raises them. */
  steps?: number;
}

/** A safety job's model, set by Ally staff after a passing crisis suite. Never by a builder. */
export interface SafetyModelSetting {
  model: string;
  /** The `chatbot_recipe_safety_checks` row whose suite passed. */
  check_id: string;
  set_by: number;
  set_at: string;
}

/** The embedding model the bot's knowledge is read with (direct OpenAI only). */
export interface EmbeddingSetting {
  model: EmbeddingModel;
  /**
   * The documents already read with `model` (not 3-small). A run reads `model` only when every
   * document it may answer from is here; otherwise 3-small, which is always kept current.
   */
  documents?: string[];
  /** A re-read in progress: the bot answers from `model` until it finishes. */
  pending?: {
    model: EmbeddingModel;
    started_at: string;
    job_id: string;
    done?: number;
    total?: number;
  };
  /** When the last re-read stopped short (nothing flipped). */
  failed_at?: string;
}

/** What a bot ran before it was converted: the pre-recipe state, for rollback and the rehearsal. */
export interface RecipeBaseline {
  engine_model: unknown;
  model_choice: unknown;
  answer_mode: string | null;
  privacy_level: string | null;
  /** Per-bot prompt or model overrides held in settings, as stored. */
  settings_prompts: unknown;
}

export interface Recipe {
  v: 1;
  parts: Record<PartRef, PartAi>;
  bot?: BotLimits;
  /** Ally staff only, through the guarded path. Keyed by safety job id. */
  safety?: Record<string, SafetyModelSetting>;
  embedding?: EmbeddingSetting;
  converted?: { at: string; baseline: RecipeBaseline };
}

export const EMPTY_RECIPE: Recipe = { v: 1, parts: {} };

/** Decision 6 (16 Dec): direct OpenAI embedding models only. */
export const EMBEDDING_MODELS = [
  'text-embedding-3-small',
  'text-embedding-3-large',
] as const;
export type EmbeddingModel = (typeof EMBEDDING_MODELS)[number];
export const DEFAULT_EMBEDDING_MODEL: EmbeddingModel = 'text-embedding-3-small';

/** The ceilings code holds whatever a recipe says (`AGENT_RUN_LIMITS`). */
export const RECIPE_LIMITS = {
  minTimeS: 8,
  /** WhatsApp: the SQS window less the send. */
  maxTimeWaitedS: 38,
  /** Chat page, bubble and Try it. */
  maxTimeStreamedS: 45,
  minSteps: 1,
  maxSteps: 6,
} as const;

/**
 * The jobs a part kind's model can write. Only builder-choosable jobs appear: never crisis, never
 * safety, never a builder-side job. The agent step is written by whichever part leads the turn
 * (decision 2), so every part kind that can lead lists it.
 */
export const PART_JOBS: Readonly<Record<string, readonly string[]>> = {
  bot: ['whatsapp-agent-step'],
  knowledge: ['whatsapp-agent-step'],
  tables: ['whatsapp-agent-step'],
  procedures: ['whatsapp-agent-step'],
  memory: ['chatbot-memory-check', 'chatbot-conversation-summary'],
  'settings:translation': ['whatsapp-translate-query'],
};

/** Part kinds with no call of their own to route (decision 7: tone; owner rules are code). */
export const PARTS_WITHOUT_A_MODEL: ReadonlySet<string> = new Set([
  'sentences',
  'settings:tone',
]);

export const partKindOf = (ref: PartRef): string => ref.split(':', 1)[0];

/** The jobs a part ref's model applies to (empty: the part has no call to route). */
export const jobsForPart = (ref: PartRef): readonly string[] => {
  if (
    PARTS_WITHOUT_A_MODEL.has(ref) ||
    PARTS_WITHOUT_A_MODEL.has(partKindOf(ref))
  )
    return [];
  return PART_JOBS[ref] ?? PART_JOBS[partKindOf(ref)] ?? [];
};

const REF = /^[a-z_]{2,24}(:[A-Za-z0-9_.-]{1,64})?$/;
export const isPartRef = (ref: unknown): ref is PartRef =>
  typeof ref === 'string' && REF.test(ref);

const clampInt = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.round(v)))
    : undefined;

const cleanPart = (raw: unknown): PartAi | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: PartAi = {};
  if (typeof r.model === 'string' && r.model.trim() && r.model.length <= 120)
    out.model = r.model.trim();
  if (PART_WHEN.includes(r.when as PartWhen)) out.when = r.when as PartWhen;
  const steps = clampInt(
    r.steps,
    RECIPE_LIMITS.minSteps,
    RECIPE_LIMITS.maxSteps,
  );
  if (steps !== undefined) out.steps = steps;
  return Object.keys(out).length ? out : null;
};

/**
 * A stored recipe, cleaned: unknown keys dropped, numbers clamped, bad refs dropped. `{}` (every bot
 * before conversion) reads as the empty recipe, which resolves exactly as today.
 */
export function parseRecipe(raw: unknown): Recipe {
  if (!raw || typeof raw !== 'object') return { v: 1, parts: {} };
  const r = raw as Record<string, unknown>;
  const parts: Record<PartRef, PartAi> = {};
  if (r.parts && typeof r.parts === 'object') {
    for (const [ref, value] of Object.entries(r.parts)) {
      const part = isPartRef(ref) ? cleanPart(value) : null;
      if (part) parts[ref] = part;
    }
  }
  const out: Recipe = { v: 1, parts };
  if (r.bot && typeof r.bot === 'object') {
    const b = r.bot as Record<string, unknown>;
    const bot: BotLimits = {};
    const time = clampInt(
      b.time_s,
      RECIPE_LIMITS.minTimeS,
      RECIPE_LIMITS.maxTimeStreamedS,
    );
    if (time !== undefined) bot.time_s = time;
    const steps = clampInt(
      b.steps,
      RECIPE_LIMITS.minSteps,
      RECIPE_LIMITS.maxSteps,
    );
    if (steps !== undefined) bot.steps = steps;
    if (Object.keys(bot).length) out.bot = bot;
  }
  if (r.safety && typeof r.safety === 'object') {
    const safety: Record<string, SafetyModelSetting> = {};
    for (const [job, value] of Object.entries(r.safety)) {
      const v = value as Partial<SafetyModelSetting> | null;
      if (
        v &&
        typeof v.model === 'string' &&
        typeof v.check_id === 'string' &&
        typeof v.set_by === 'number' &&
        typeof v.set_at === 'string'
      ) {
        safety[job] = {
          model: v.model,
          check_id: v.check_id,
          set_by: v.set_by,
          set_at: v.set_at,
        };
      }
    }
    if (Object.keys(safety).length) out.safety = safety;
  }
  if (r.embedding && typeof r.embedding === 'object') {
    const e = r.embedding as Record<string, unknown>;
    if (EMBEDDING_MODELS.includes(e.model as EmbeddingModel)) {
      const embedding: EmbeddingSetting = { model: e.model as EmbeddingModel };
      const p = e.pending as Record<string, unknown> | undefined;
      if (
        p &&
        EMBEDDING_MODELS.includes(p.model as EmbeddingModel) &&
        typeof p.started_at === 'string' &&
        typeof p.job_id === 'string'
      ) {
        embedding.pending = {
          model: p.model as EmbeddingModel,
          started_at: p.started_at,
          job_id: p.job_id,
          ...(typeof p.done === 'number' ? { done: p.done } : {}),
          ...(typeof p.total === 'number' ? { total: p.total } : {}),
        };
      }
      if (typeof e.failed_at === 'string') embedding.failed_at = e.failed_at;
      if (Array.isArray(e.documents)) {
        embedding.documents = e.documents.filter(
          (d): d is string => typeof d === 'string',
        );
      }
      out.embedding = embedding;
    }
  }
  if (r.converted && typeof r.converted === 'object') {
    const c = r.converted as Record<string, unknown>;
    if (
      typeof c.at === 'string' &&
      c.baseline &&
      typeof c.baseline === 'object'
    )
      out.converted = { at: c.at, baseline: c.baseline as RecipeBaseline };
  }
  return out;
}

/** Whether a recipe changes anything a run does (an empty or converted-only one doesn't). */
export const recipeIsActive = (recipe: Recipe): boolean =>
  Object.keys(recipe.parts).length > 0 ||
  !!recipe.bot ||
  !!recipe.safety ||
  (!!recipe.embedding && recipe.embedding.model !== DEFAULT_EMBEDDING_MODEL);
