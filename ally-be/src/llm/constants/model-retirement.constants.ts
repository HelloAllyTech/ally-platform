import { bareModelId } from '../router/openrouter-model';

/**
 * FX20 H (T20-22, T16-12): the one place a model's end date is written down.
 *
 * Every model the platform may run that has an announced end date carries it here, as the
 * provider announced it. The live checks still read the providers' own lists (CM1's OpenAI check,
 * the router's OpenRouter check), but those need a key and only see what they're asked about: with
 * the router off, a job on its direct default was never checked, which is how the reply check,
 * translation and the helpline's risk screen stayed on `gpt-4o-mini` past two notes. This list
 * needs no key, so the hourly check (`ModelRetirementService`), the admin Model map and the CI guard
 * (`model-retirement.guard.spec.ts`) all read the same date.
 *
 * Keys are our bare ids (`gpt-4o-mini`), never OpenRouter's (`openai/gpt-4o-mini`): `retiresOn`
 * looks either up. A dated snapshot (`gpt-4o-mini-2024-07-18`) is listed on its own.
 */
export interface ModelRetirement {
  /** ISO date (YYYY-MM-DD): the first day the provider no longer serves it. */
  retiresOn: string;
  /** Where the date comes from, so the next reader can check it. */
  source: string;
}

export const MODEL_RETIREMENTS: Readonly<Record<string, ModelRetirement>> = {
  'gpt-4o-mini': {
    retiresOn: '2027-01-14',
    source: "OpenAI's deprecation notice (ally-ai CM1 note, 7 Dec 2026)",
  },
  'gpt-4o-mini-2024-07-18': {
    retiresOn: '2027-01-14',
    source: "OpenAI's deprecation notice (ally-ai CM1 note, 7 Dec 2026)",
  },
  'gpt-5': {
    retiresOn: '2026-12-11',
    source: 'OpenAI shut-down notice (llm-model-registry note)',
  },
  'gpt-5-mini': {
    retiresOn: '2026-12-11',
    source: 'OpenAI shut-down notice (llm-model-registry note)',
  },
};

/** Days before an end date when the hourly check starts alerting. */
export const RETIREMENT_ALERT_DAYS = 60;
/** Days before an end date when CI refuses a default, safety model or recipe that uses it. */
export const RETIREMENT_CI_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The model's end date (YYYY-MM-DD), or null when none is announced. Takes either spelling. */
export function retiresOn(model: string | null | undefined): string | null {
  const raw = String(model ?? '').trim();
  if (!raw) return null;
  const bare = bareModelId(raw).toLowerCase();
  return (
    MODEL_RETIREMENTS[bare]?.retiresOn ??
    MODEL_RETIREMENTS[raw.toLowerCase()]?.retiresOn ??
    null
  );
}

/** Whole days from `today` to the model's end date (negative once past), or null with no date. */
export function daysToRetirement(
  model: string | null | undefined,
  today: Date,
): number | null {
  const date = retiresOn(model);
  if (!date) return null;
  const start = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Math.round((Date.parse(`${date}T00:00:00Z`) - start) / DAY_MS);
}

/** Whether the model retires within `days` of `today` (or already has). */
export function retiresWithin(
  model: string | null | undefined,
  days: number,
  today: Date,
): boolean {
  const left = daysToRetirement(model, today);
  return left !== null && left <= days;
}

/**
 * A dated, named exception to the CI guard while a move waits on a decision. Each lists the exact
 * uses it covers: a new use of the model fails at once. It lapses `RETIREMENT_WAIVER_MARGIN_DAYS`
 * before the end date whatever happens, so a forgotten waiver can't carry a model past its date.
 */
export interface RetirementWaiver {
  model: string;
  /** Why it waits, and who decides. */
  reason: string;
  /** Exactly the uses (`where`, as `codeModelUses` names them) this covers. */
  uses: readonly string[];
}

export const RETIREMENT_WAIVER_MARGIN_DAYS = 7;

export const RETIREMENT_WAIVERS: readonly RetirementWaiver[] = [
  {
    model: 'gpt-4o-mini',
    reason:
      'FX20 H3: the replacement is benched (reply check, translation, crisis suite) and Shehbaz picks it. ' +
      'Every job on the fast tier moves with it.',
    uses: [
      'job whatsapp-translate-query',
      'job exact-answers-match',
      'job output-screen (safety)',
      'job session-library-suggest',
      'job practice-step-character',
      'job practice-step-hint',
      'job practice-step-feedback',
      'job knowledge-conflict-judge',
      'job whatsapp-campaign-draft',
      'job knowledge-book-chaptering',
      'job knowledge-personal-data-scan',
      'job assistant-copilot-researcher',
      'job assistant-copilot-summary',
      'job assistant-copilot-change-check',
      'job assistant-copilot-compare',
      'job assistant-copilot-catch-up',
      'job assistant-copilot-check-redact',
      'job assistant-copilot-exact-answer-draft',
      'job helpline-risk-screen (safety)',
    ],
  },
];
