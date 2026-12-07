/**
 * Which configured models need moving, judged against the provider's model list (chunk CM1).
 *
 * OpenAI's `GET /v1/models` gives each model a `shutdown_date`. A configured model whose date is
 * within `MODEL_SHUTDOWN_WARN_DAYS`, past, or that the list no longer has, is a finding. Only
 * OpenAI-looking ids are judged: no other provider's list carries a date, so a Gemini or Claude id
 * is skipped rather than reported missing.
 */
export const MODEL_SHUTDOWN_WARN_DAYS = 30;

const OPENAI_ID = /^(gpt-|chatgpt-|o\d)/i;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Where a model is configured (a task id, a prompt code, a config row) and the id itself. */
export interface ConfiguredModel {
  where: string;
  model: string;
}

/** Every listed model id, with its shutdown date as `YYYY-MM-DD`, or null when none is announced. */
export type ModelCatalogue = Map<string, string | null>;

export interface ModelFinding {
  model: string;
  status: 'soon' | 'gone';
  shutdownDate: string | null;
  where: string[];
}

/** OpenAI's list → id → date. `shutdown_date` arrives as an ISO date or a unix timestamp. */
export function catalogueFrom(
  data: Array<{ id: string; shutdown_date?: unknown }>,
): ModelCatalogue {
  const out: ModelCatalogue = new Map();
  for (const m of data) {
    const raw = m.shutdown_date;
    let date: string | null = null;
    if (typeof raw === 'number') {
      date = new Date(raw * 1000).toISOString().slice(0, 10);
    } else if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
      date = raw.slice(0, 10);
    }
    out.set(m.id, date);
  }
  return out;
}

/**
 * The model id inside a registry value: `'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)'` is
 * `gpt-5.6-luna`. Null for anything that isn't a single id (`'resolved'`, `'multiple'`).
 */
export function modelIdOf(value: string | null | undefined): string | null {
  const first = (value ?? '').trim().split(/\s+/)[0] ?? '';
  return /^[a-z0-9][\w.:-]*$/i.test(first) ? first : null;
}

/** The findings, one per model (with every place it is configured), soonest first. */
export function assessModels(
  configured: ConfiguredModel[],
  catalogue: ModelCatalogue,
  today: Date,
  warnDays = MODEL_SHUTDOWN_WARN_DAYS,
): ModelFinding[] {
  const todayIso = today.toISOString().slice(0, 10);
  const horizon = new Date(today.getTime() + warnDays * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const byModel = new Map<string, ModelFinding>();
  for (const { where, model } of configured) {
    if (!OPENAI_ID.test(model)) continue;
    let status: ModelFinding['status'] | null = null;
    let shutdownDate: string | null = null;
    if (!catalogue.has(model)) {
      status = 'gone';
    } else {
      shutdownDate = catalogue.get(model) ?? null;
      if (shutdownDate && shutdownDate <= todayIso) status = 'gone';
      else if (shutdownDate && shutdownDate <= horizon) status = 'soon';
    }
    if (!status) continue;
    const found = byModel.get(model);
    if (found) {
      if (!found.where.includes(where)) found.where.push(where);
    } else {
      byModel.set(model, { model, status, shutdownDate, where: [where] });
    }
  }
  return [...byModel.values()].sort((a, b) =>
    (a.shutdownDate ?? '0000').localeCompare(b.shutdownDate ?? '0000'),
  );
}

/** One line per finding, for the alert. Names where, never what any person said. */
export function describeFinding(f: ModelFinding): string {
  const where =
    f.where.slice(0, 8).join(', ') + (f.where.length > 8 ? ', …' : '');
  if (f.status === 'soon') {
    return `${f.model} shuts down on ${f.shutdownDate} (used by ${where})`;
  }
  return f.shutdownDate
    ? `${f.model} was shut down on ${f.shutdownDate} (used by ${where})`
    : `${f.model} is not in OpenAI's model list (used by ${where})`;
}
