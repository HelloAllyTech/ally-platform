import { MODEL_SHUTDOWN_WARN_DAYS } from '../util/model-shutdown.util';
import { PrivacyLevel } from './router.types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** One model the router may send (OpenRouter's id), the levels it's used at, and where. */
export interface RouterModelUse {
  model: string;
  levels: Set<PrivacyLevel>;
  where: Set<string>;
}

/**
 * RO1 D: an endpoint a Strict call may be pinned to: on OpenRouter's zero-retention list and
 * keeping nothing, not even for a safety review (`safety_retention: false`). `tag` is what
 * OpenRouter's `provider.only` takes; `name` is what a response's `provider` says.
 */
export interface StrictProvider {
  tag: string;
  name: string;
}

/** OpenRouter's lists, as the check reads them. */
export interface OpenRouterCatalogue {
  /** Every listed model id → its `expiration_date` (YYYY-MM-DD) or null. */
  models: Map<string, string | null>;
  /** Model ids with at least one zero-retention endpoint (`/endpoints/zdr`). */
  zeroRetention: Set<string>;
  /**
   * RO1 D: model id → its Strict providers. When present, a model at Strict needs one of these,
   * not merely a listed endpoint: OpenRouter's `zdr: true` still lets an endpoint that keeps
   * flagged requests for a safety review serve the call (M12-6: OpenAI did).
   */
  strictProviders?: Map<string, StrictProvider[]>;
}

const TAG = /^[a-z0-9][a-z0-9._-]{0,40}(\/[a-z0-9._-]{1,40})?$/i;

/** OpenRouter's `/endpoints/zdr` → model id → the endpoints that keep nothing at all. */
export const strictProvidersFrom = (
  data: Array<{
    model_id?: unknown;
    tag?: unknown;
    provider_name?: unknown;
    safety_retention?: unknown;
  }>,
): Map<string, StrictProvider[]> => {
  const out = new Map<string, StrictProvider[]>();
  for (const row of data) {
    // Only an explicit false: a missing flag is not a promise.
    if (row.safety_retention !== false) continue;
    if (typeof row.model_id !== 'string' || !row.model_id) continue;
    if (typeof row.tag !== 'string' || !TAG.test(row.tag)) continue;
    const name =
      typeof row.provider_name === 'string' && row.provider_name.trim()
        ? row.provider_name.trim().slice(0, 60)
        : row.tag;
    const list = out.get(row.model_id) ?? [];
    if (!list.some((p) => p.tag === row.tag)) list.push({ tag: row.tag, name });
    out.set(row.model_id, list);
  }
  return out;
};

/**
 * Whether a provider OpenRouter says served a call is one of the Strict providers: by its
 * name, or by its tag's slug (`google-vertex/global` → `google-vertex`).
 */
export const servedByStrictProvider = (
  served: string | null | undefined,
  providers: readonly StrictProvider[],
): boolean => {
  const s = (served ?? '').trim().toLowerCase();
  if (!s) return false;
  return providers.some(
    (p) =>
      p.name.toLowerCase() === s ||
      p.tag.toLowerCase() === s ||
      p.tag.split('/')[0].toLowerCase() === s,
  );
};

export interface RouterModelFinding {
  model: string;
  status: 'soon' | 'gone' | 'no_provider';
  date: string | null;
  /** For `no_provider`: the level with no provider left. */
  level?: PrivacyLevel;
  where: string[];
}

/** OpenRouter's `/models` → id → expiration date. */
export const modelsFrom = (
  data: Array<{ id: string; expiration_date?: unknown }>,
): Map<string, string | null> => {
  const out = new Map<string, string | null>();
  for (const row of data) {
    const raw = row.expiration_date;
    out.set(
      row.id,
      typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)
        ? raw.slice(0, 10)
        : typeof raw === 'number'
          ? new Date(raw * 1000).toISOString().slice(0, 10)
          : null,
    );
  }
  return out;
};

/**
 * MESH1: which router models need moving. A model past its date, or gone from the list, is
 * `gone` (the router stops using it); within 30 days, `soon`. A model used at Strict with no
 * zero-retention endpoint left is `no_provider` at Strict: every call to it would fail.
 * Standard needs any endpoint at all (OpenRouter's endpoint list carries no training policy).
 */
export const assessRouterModels = (
  uses: RouterModelUse[],
  catalogue: OpenRouterCatalogue,
  today: Date,
  warnDays = MODEL_SHUTDOWN_WARN_DAYS,
): RouterModelFinding[] => {
  const todayIso = today.toISOString().slice(0, 10);
  const horizon = new Date(today.getTime() + warnDays * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const findings: RouterModelFinding[] = [];
  for (const use of uses) {
    const where = [...use.where].sort();
    if (!catalogue.models.has(use.model)) {
      findings.push({ model: use.model, status: 'gone', date: null, where });
      continue;
    }
    const date = catalogue.models.get(use.model) ?? null;
    if (date && date <= todayIso) {
      findings.push({ model: use.model, status: 'gone', date, where });
      continue;
    }
    if (date && date <= horizon) {
      findings.push({ model: use.model, status: 'soon', date, where });
    }
    const strict = catalogue.strictProviders
      ? (catalogue.strictProviders.get(use.model)?.length ?? 0) > 0
      : catalogue.zeroRetention.has(use.model);
    if (use.levels.has(PrivacyLevel.STRICT) && !strict) {
      findings.push({
        model: use.model,
        status: 'no_provider',
        date: null,
        level: PrivacyLevel.STRICT,
        where,
      });
    }
  }
  return findings.sort((a, b) =>
    (a.date ?? '0000').localeCompare(b.date ?? '0000'),
  );
};

export const describeRouterFinding = (f: RouterModelFinding): string => {
  const where =
    f.where.slice(0, 8).join(', ') + (f.where.length > 8 ? ', …' : '');
  if (f.status === 'soon') {
    return `${f.model} expires on OpenRouter on ${f.date} (${where})`;
  }
  if (f.status === 'no_provider') {
    return `${f.model} has no zero-retention provider left, so Strict bots can't use it (${where})`;
  }
  return f.date
    ? `${f.model} expired on OpenRouter on ${f.date}; the router no longer sends it (${where})`
    : `${f.model} is not in OpenRouter's model list; the router no longer sends it (${where})`;
};

/** A job whose failure rate needs a look: counts only, never a message. */
export interface JobFailureRate {
  job: string;
  calls: number;
  failed: number;
}

/** Jobs at or over the alert rate, with enough calls to mean something. */
export const failingJobs = (
  rows: JobFailureRate[],
  { minCalls = 20, rate = 0.1 } = {},
): JobFailureRate[] =>
  rows.filter((row) => row.calls >= minCalls && row.failed / row.calls >= rate);
