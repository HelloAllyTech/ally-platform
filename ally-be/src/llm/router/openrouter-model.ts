/**
 * MESH1: our model ids as OpenRouter names them, and the builder allowlist.
 *
 * OpenRouter prefixes the vendor (`openai/gpt-6-luna`) and spells Claude's
 * version with dots (`anthropic/claude-sonnet-5.5`, where we write
 * `claude-sonnet-5-5`). Checked against https://openrouter.ai/api/v1/models on
 * 14 Dec 2026 (`MESH1-STEP0.md` §3a).
 */

/** OpenRouter's auto-router. Allowed on the test bench only, never for a live bot. */
export const OPENROUTER_AUTO = 'openrouter/auto';

const VENDOR_PREFIX =
  /^(openai|anthropic|google|meta-llama|mistralai|x-ai|qwen|deepseek|openrouter)\//i;

/**
 * Whether a model id names an OpenRouter model (`vendor/model`). 12-17: a catalog row whose id
 * has a vendor prefix is called through OpenRouter; a bare id goes to its vendor directly, so
 * the same model can be listed twice and picked either way.
 */
export const isOpenRouterModel = (model: string | null | undefined): boolean =>
  VENDOR_PREFIX.test(String(model ?? '').trim());

/**
 * Whether two ids are the same underlying model, whichever way each is reached:
 * `google/gemini-2.5-flash` and `gemini-2.5-flash` are one model.
 */
export const sameModel = (a: string, b: string): boolean =>
  bareModelId(a).toLowerCase() === bareModelId(b).toLowerCase();

/**
 * Our own spelling of an OpenRouter id, as the vendor's API takes it:
 * `openai/gpt-5.4` → `gpt-5.4`, `anthropic/claude-sonnet-5.5` → `claude-sonnet-5-5`.
 */
export const bareModelId = (model: string): string => {
  const id = model.trim();
  if (/^anthropic\//i.test(id)) {
    return id.replace(/^anthropic\//i, '').replace(/-(\d+)\.(\d+)$/, '-$1-$2');
  }
  return id.replace(VENDOR_PREFIX, '');
};

/** Our model id as OpenRouter names it. Already-prefixed ids pass through. */
export const toOpenRouterModel = (model: string): string => {
  const id = model.trim();
  if (VENDOR_PREFIX.test(id)) return id;
  if (/^(gpt|o\d|chatgpt|text-embedding|whisper)[-.]/i.test(id)) {
    return `openai/${id}`;
  }
  if (/^claude[-.]/i.test(id)) {
    // claude-sonnet-5-5 → claude-sonnet-5.5; claude-haiku-4-5-20251001 → claude-haiku-4.5
    const dotted = id
      .replace(/-(\d{8})$/, '')
      .replace(/-(\d+)-(\d+)$/, '-$1.$2');
    return `anthropic/${dotted}`;
  }
  if (/^(models\/)?gemini[-.]/i.test(id)) {
    return `google/${id.replace(/^models\//, '')}`;
  }
  return id;
};

/**
 * The vendor that serves a model directly with Ally's own key, or undefined when
 * only OpenRouter serves it. Used by the emergency switch: a builder's own model
 * with no direct vendor falls back to the job's standard model.
 */
export const directVendorFor = (
  model: string,
): 'openai' | 'anthropic' | 'gemini' | undefined => {
  const id = model.trim().toLowerCase();
  if (id.startsWith('openai/')) return directVendorFor(id.slice(7));
  if (id.startsWith('anthropic/')) return 'anthropic';
  if (id.startsWith('google/gemini')) return 'gemini';
  if (VENDOR_PREFIX.test(id)) return undefined;
  if (/^(gpt|o\d|chatgpt)[-.]/.test(id)) return 'openai';
  if (/^claude[-.]/.test(id)) return 'anthropic';
  if (/^(models\/)?gemini[-.]/.test(id)) return 'gemini';
  return undefined;
};

/**
 * The models a builder may choose ("Choose my own") in MESH1: one Ally list.
 * A model must also have a provider at the bot's privacy level and no passed
 * shutdown date; the router checks both when it runs (the model check keeps the
 * list honest daily). Per-account and per-bot lists come with MESH2 and MESH3
 * through `allowedModelsFor`'s hook.
 */
export const BUILDER_MODEL_ALLOWLIST: readonly string[] = [
  'openai/gpt-6-luna',
  'openai/gpt-5.6-luna',
  'openai/gpt-5.4-mini',
  'openai/gpt-5.4',
  'openai/gpt-6.1-terra',
  'anthropic/claude-haiku-5.5',
  'anthropic/claude-sonnet-5.5',
  'google/gemini-3.5-flash-lite',
  'google/gemini-3.8-flash',
];

/**
 * Which models a builder may choose for this account and bot. MESH1: the Ally
 * list for everyone. The account and bot ids are the hook MESH2 and MESH3 fill.
 */
export const allowedModelsFor = (
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  accountId?: number | string | null,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  chatbotId?: string | null,
): readonly string[] => BUILDER_MODEL_ALLOWLIST;

/** Whether a model may be chosen for a live bot. `openrouter/auto` never may. */
export const isAllowedOwnModel = (
  model: string,
  allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
): boolean => {
  const id = toOpenRouterModel(model);
  if (id === OPENROUTER_AUTO || id.startsWith('openrouter/')) return false;
  return allowlist.includes(id);
};
