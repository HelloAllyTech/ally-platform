import { STRATEGY_FEED } from '../constants/strategy-agent.constants';
import { StrategyQuestionFormat } from '../enum/strategy-agent.enum';
import type {
  StrategyAnswerChoice,
  StrategyFormatConfig,
  StrategyQuestionOption,
} from '../type/strategy-agent.type';

/**
 * The card-format registry (decision D12, spec §7.3). Each format has a rule for the options a
 * question must carry and a rule for the choice an answer must make. The agent may use any
 * format here; an unknown format is coerced to pick_one. Every card also allows "Something else"
 * (free text), "Not sure" and "Skip", which are answer kinds, not formats.
 */
export const STRATEGY_FORMATS: Record<
  StrategyQuestionFormat,
  { label: string; minOptions: number; maxOptions: number; describe: string }
> = {
  [StrategyQuestionFormat.PICK_ONE]: {
    label: 'Pick one',
    minOptions: 2,
    maxOptions: STRATEGY_FEED.MAX_OPTIONS,
    describe: 'Choose a single option; each option has a one-line consequence.',
  },
  [StrategyQuestionFormat.PICK_SEVERAL]: {
    label: 'Pick several',
    minOptions: 3,
    maxOptions: STRATEGY_FEED.MAX_OPTIONS,
    describe:
      'Choose every option that applies (formatConfig.maxPicks optional).',
  },
  [StrategyQuestionFormat.RANK]: {
    label: 'Rank these',
    minOptions: 3,
    maxOptions: STRATEGY_FEED.MAX_OPTIONS,
    describe: 'Put every option in order, most important first.',
  },
  [StrategyQuestionFormat.THIS_VS_THAT]: {
    label: 'This vs that',
    minOptions: 2,
    maxOptions: 2,
    describe:
      'A head-to-head trade-off between exactly two options, plus how sure (0–1).',
  },
  [StrategyQuestionFormat.SCALE]: {
    label: 'Scale',
    minOptions: 0,
    maxOptions: 0,
    describe:
      'A value on a scale (formatConfig: min, max, minLabel, maxLabel). No options.',
  },
  [StrategyQuestionFormat.ALLOCATE]: {
    label: 'Allocate 100 points',
    minOptions: 2,
    maxOptions: STRATEGY_FEED.MAX_OPTIONS,
    describe: 'Spread 100 points across the options to show relative weight.',
  },
  [StrategyQuestionFormat.YES_NO]: {
    label: 'Yes or no',
    minOptions: 2,
    maxOptions: 2,
    describe: 'Two options: yes and no, each with its consequence.',
  },
};

export const isKnownFormat = (
  value: unknown,
): value is StrategyQuestionFormat =>
  typeof value === 'string' &&
  (Object.values(StrategyQuestionFormat) as string[]).includes(value);

/**
 * Normalise a drafted question's format, options and config. Returns the cleaned values, or an
 * error the question engine logs (the draft is dropped, never shown half-valid).
 */
export function normaliseDraftFormat(input: {
  format: unknown;
  options: unknown;
  formatConfig?: unknown;
}):
  | {
      ok: true;
      format: StrategyQuestionFormat;
      options: StrategyQuestionOption[];
      formatConfig?: StrategyFormatConfig;
    }
  | { ok: false; error: string } {
  let format = isKnownFormat(input.format)
    ? input.format
    : StrategyQuestionFormat.PICK_ONE;
  const raw = Array.isArray(input.options) ? input.options : [];
  const seen = new Set<string>();
  const options: StrategyQuestionOption[] = [];
  raw.forEach((option: any, index: number) => {
    const label = String(option?.label ?? '')
      .trim()
      .slice(0, 200);
    if (!label) return;
    let id =
      String(option?.id ?? '')
        .trim()
        .slice(0, 40) || `o${index + 1}`;
    while (seen.has(id)) id = `${id}_${index + 1}`;
    seen.add(id);
    options.push({
      id,
      label,
      ...(option?.consequence
        ? { consequence: String(option.consequence).trim().slice(0, 240) }
        : {}),
      ...(Array.isArray(option?.evidenceIds) && option.evidenceIds.length
        ? { evidenceIds: option.evidenceIds.map(String).slice(0, 5) }
        : {}),
      ...(option?.contrarian ? { contrarian: true } : {}),
    });
  });

  if (format === StrategyQuestionFormat.SCALE) {
    const cfg = (input.formatConfig ?? {}) as StrategyFormatConfig;
    const min = Number.isFinite(Number(cfg.min)) ? Number(cfg.min) : 1;
    const max = Number.isFinite(Number(cfg.max)) ? Number(cfg.max) : 5;
    if (max <= min) return { ok: false, error: 'Scale max must exceed min.' };
    return {
      ok: true,
      format,
      options: [],
      formatConfig: {
        min,
        max,
        ...(cfg.minLabel
          ? { minLabel: String(cfg.minLabel).slice(0, 60) }
          : {}),
        ...(cfg.maxLabel
          ? { maxLabel: String(cfg.maxLabel).slice(0, 60) }
          : {}),
      },
    };
  }

  // A two-option "pick several" or "rank" is really a pick-one; keep the card answerable.
  if (
    (format === StrategyQuestionFormat.PICK_SEVERAL ||
      format === StrategyQuestionFormat.RANK) &&
    options.length === 2
  ) {
    format = StrategyQuestionFormat.PICK_ONE;
  }
  const rule = STRATEGY_FORMATS[format];
  if (options.length < rule.minOptions) {
    return {
      ok: false,
      error: `${rule.label} needs at least ${rule.minOptions} options.`,
    };
  }
  const trimmed = options.slice(0, rule.maxOptions);
  const cfg = (input.formatConfig ?? {}) as StrategyFormatConfig;
  const formatConfig: StrategyFormatConfig | undefined =
    format === StrategyQuestionFormat.PICK_SEVERAL && Number(cfg.maxPicks) > 0
      ? { maxPicks: Math.min(Number(cfg.maxPicks), trimmed.length) }
      : undefined;
  return {
    ok: true,
    format,
    options: trimmed,
    ...(formatConfig ? { formatConfig } : {}),
  };
}

/**
 * Check an answer's choice against its card. A free-text-only answer ("Something else") passes
 * with an empty choice. Returns an error message for the owner, or null when valid.
 */
export function validateChoice(
  question: {
    format: StrategyQuestionFormat;
    options: StrategyQuestionOption[];
    formatConfig?: StrategyFormatConfig | null;
  },
  choice: StrategyAnswerChoice | null | undefined,
  freeText: string | null | undefined,
): string | null {
  const hasText = Boolean(freeText && freeText.trim());
  const empty =
    !choice ||
    (choice.optionId === undefined &&
      !choice.optionIds?.length &&
      !choice.order?.length &&
      choice.value === undefined &&
      !choice.allocation);
  if (empty) return hasText ? null : 'Pick an option or write your own answer.';

  const ids = new Set(question.options.map((o) => o.id));
  switch (question.format) {
    case StrategyQuestionFormat.PICK_ONE:
    case StrategyQuestionFormat.YES_NO:
    case StrategyQuestionFormat.THIS_VS_THAT:
      return choice.optionId && ids.has(choice.optionId)
        ? null
        : 'That option is not on this card.';
    case StrategyQuestionFormat.PICK_SEVERAL: {
      const picked = choice.optionIds ?? [];
      if (!picked.length || picked.some((id) => !ids.has(id))) {
        return 'Pick one or more options from this card.';
      }
      if (new Set(picked).size !== picked.length) return 'Each option once.';
      const max = question.formatConfig?.maxPicks;
      return max && picked.length > max ? `Pick at most ${max}.` : null;
    }
    case StrategyQuestionFormat.RANK: {
      const order = choice.order ?? [];
      const complete =
        order.length === ids.size &&
        new Set(order).size === order.length &&
        order.every((id) => ids.has(id));
      return complete ? null : 'Put every option in order.';
    }
    case StrategyQuestionFormat.SCALE: {
      const min = question.formatConfig?.min ?? 1;
      const max = question.formatConfig?.max ?? 5;
      const value = Number(choice.value);
      return Number.isFinite(value) && value >= min && value <= max
        ? null
        : `Choose a value from ${min} to ${max}.`;
    }
    case StrategyQuestionFormat.ALLOCATE: {
      const allocation = choice.allocation ?? {};
      const entries = Object.entries(allocation);
      if (
        entries.some(([id, points]) => !ids.has(id) || !(Number(points) >= 0))
      ) {
        return 'Points can only go to options on this card.';
      }
      const total = entries.reduce(
        (sum, [, points]) => sum + Number(points),
        0,
      );
      return Math.round(total) === 100 ? null : 'Points must add up to 100.';
    }
    default:
      return 'Unknown card format.';
  }
}

/** A one-line, human-readable reading of a choice, for the decision log and prompts. */
export function describeChoice(
  question: {
    format: StrategyQuestionFormat;
    options: StrategyQuestionOption[];
    formatConfig?: StrategyFormatConfig | null;
  },
  choice: StrategyAnswerChoice | null | undefined,
  freeText?: string | null,
  confidence?: number | null,
): string {
  const label = (id: string) =>
    question.options.find((o) => o.id === id)?.label ?? id;
  const parts: string[] = [];
  if (choice?.optionId) parts.push(`Chose: ${label(choice.optionId)}`);
  if (choice?.optionIds?.length) {
    parts.push(`Chose: ${choice.optionIds.map(label).join('; ')}`);
  }
  if (choice?.order?.length) {
    parts.push(
      `Ranked: ${choice.order.map((id, i) => `${i + 1}. ${label(id)}`).join(' ')}`,
    );
  }
  if (choice?.value !== undefined && choice?.value !== null) {
    const cfg = question.formatConfig ?? {};
    parts.push(
      `Scale: ${choice.value} (${cfg.min ?? 1} = ${cfg.minLabel ?? 'low'}, ${cfg.max ?? 5} = ${cfg.maxLabel ?? 'high'})`,
    );
  }
  if (choice?.allocation) {
    parts.push(
      `Points: ${Object.entries(choice.allocation)
        .filter(([, p]) => Number(p) > 0)
        .map(([id, p]) => `${label(id)} ${p}`)
        .join(', ')}`,
    );
  }
  if (confidence !== undefined && confidence !== null) {
    parts.push(`How sure: ${Math.round(confidence * 100)}%`);
  }
  if (freeText && freeText.trim())
    parts.push(`In their words: ${freeText.trim()}`);
  return parts.join(' | ');
}
