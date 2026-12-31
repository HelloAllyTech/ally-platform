/**
 * Decision cards: the rules, as pure code (Hub rule 3). A card an agent posts must carry what lets
 * a person decide in seconds: at least one source link, a clear ask in one of the card formats, and,
 * when the agent has a view, one recommended option with its reason. A recommendation and a line on
 * what each option means are optional (owner, 2026-12-19: the Strategy Agent never argues for an
 * option). Vague asks are refused before they reach anyone.
 */

/** The ways a card can be answered. The last four are Strategy's, one for one. */
export const DECISION_FORMATS = [
  'pick_one',
  'yes_no',
  'this_vs_that',
  'pick_several',
  'rank',
  'scale',
  'allocate',
] as const;
export type DecisionFormat = (typeof DECISION_FORMATS)[number];
const SINGLE_CHOICE: DecisionFormat[] = ['pick_one', 'yes_no', 'this_vs_that'];
export const isSingleChoice = (f: string) =>
  SINGLE_CHOICE.includes(f as DecisionFormat);

/** Extra settings a format needs: scale ends and labels, a cap on picks. */
export interface DecisionFormatConfig {
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  maxPicks?: number;
}

export const DECISION_CARD_SOURCES = [
  'strategy',
  'pm_agent',
  'bug_hunter',
  'hub_agent',
  /** 12-25: "Looks like a bug", asked by the Hub itself (`bug-questions/`). */
  'hub_bug_question',
  /** 12-25: "Did this solve the problem?", asked by the Hub itself (`outcomes/`). */
  'hub_outcome',
  /** 12-30: "Is it live?", once its code has merged, asked by the Hub itself (`outcomes/`). */
  'hub_release',
  /** 12-30: what would make the next PRDs better, asked by the Hub itself (`prd-questions/`). */
  'hub_prd_question',
  'agents_v2',
  /** "Can this code go?", asked by the code cleanup routine (`src/code-cleanup/`). */
  'code_cleanup',
  'other',
] as const;
export type DecisionCardSource = (typeof DECISION_CARD_SOURCES)[number];

export const DECISION_PRIORITIES = ['blocking', 'normal', 'low'] as const;
export type DecisionPriority = (typeof DECISION_PRIORITIES)[number];

export const DECISION_CARD_LIMITS = {
  title: { min: 3, max: 200 },
  context: { max: 2000 },
  options: { min: 2, max: 6 },
  key: { max: 60 },
  label: { max: 120 },
  consequence: { max: 300 },
  reason: { min: 3, max: 300 },
  sources: { min: 1, max: 5 },
  sourceLabel: { max: 120 },
  externalRef: { max: 200 },
  freeText: { min: 1, max: 2000 },
  /** Cards one source can show at once; the rest wait behind them (no card is lost). */
  perSourceVisible: 10,
} as const;

export interface DecisionOption {
  key: string;
  label: string;
  /** One line: what picking this means. Optional. */
  consequence?: string;
  recommended?: boolean;
}

export interface DecisionSource {
  label: string;
  /** An https link, or a path inside the admin dashboard that starts with `/`. */
  url: string;
}

export interface NewDecisionCard {
  source: DecisionCardSource;
  externalRef: string;
  recipientUserId: number;
  title: string;
  context?: string;
  /** Default `pick_one`. */
  format?: DecisionFormat;
  formatConfig?: DecisionFormatConfig | null;
  /** None for `scale`; 2 to 6 for every other format. */
  options: DecisionOption[];
  /** Required with a recommended option, and only then. */
  recommendedReason?: string | null;
  sources: DecisionSource[];
  allowFreeText?: boolean;
  /** Adds "Not sure" as an answer. */
  allowNotSure?: boolean;
  priority?: DecisionPriority;
}

/** An answer, shaped by the card's format. `text` may go with any of them. */
export interface DecisionAnswer {
  optionKey?: string;
  optionKeys?: string[];
  order?: string[];
  value?: number;
  allocation?: Record<string, number>;
  text?: string;
  /** "Not sure": the agent is told, and no choice is made. */
  notSure?: boolean;
  /** 0 to 1: how sure the person is (Strategy asks). */
  confidence?: number;
}

const PRIORITY_RANK: Record<DecisionPriority, number> = {
  blocking: 0,
  normal: 1,
  low: 2,
};
export const priorityRank = (p: string): number =>
  PRIORITY_RANK[p as DecisionPriority] ?? 1;

const goodLink = (url: string) =>
  /^https:\/\/[^\s]+$/.test(url) || /^\/[^\s/][^\s]*$/.test(url);

/** What is wrong with a card, in plain words, or null when it can be posted. */
export function cardProblem(c: NewDecisionCard): string | null {
  const L = DECISION_CARD_LIMITS;
  if (!DECISION_CARD_SOURCES.includes(c.source)) return 'Unknown source.';
  if (!c.externalRef?.trim() || c.externalRef.length > L.externalRef.max)
    return 'A card needs an externalRef of up to 200 characters.';
  const title = c.title?.trim() ?? '';
  if (title.length < L.title.min || title.length > L.title.max)
    return 'The title must be 3 to 200 characters.';
  if ((c.context ?? '').length > L.context.max)
    return 'The context is too long (2,000 characters at most).';
  if (c.priority && !DECISION_PRIORITIES.includes(c.priority))
    return 'Unknown priority.';
  const format = c.format ?? 'pick_one';
  if (!DECISION_FORMATS.includes(format)) return 'Unknown card format.';
  const opts = c.options ?? [];
  if (format === 'scale') {
    if (opts.length) return 'A scale card has no options.';
    const { min = 1, max = 5 } = c.formatConfig ?? {};
    if (!Number.isInteger(min) || !Number.isInteger(max) || min >= max)
      return 'A scale needs whole numbers, with the low end below the high end.';
  } else {
    if (opts.length < L.options.min || opts.length > L.options.max)
      return 'A card needs 2 to 6 options.';
    const keys = new Set<string>();
    for (const o of opts) {
      if (!o.key?.trim() || o.key.length > L.key.max || keys.has(o.key))
        return 'Each option needs its own short key.';
      keys.add(o.key);
      if (!o.label?.trim() || o.label.length > L.label.max)
        return 'Each option needs a label of up to 120 characters.';
      if ((o.consequence ?? '').length > L.consequence.max)
        return `Option "${o.key}": the line on what it means is too long.`;
    }
  }
  const rec = opts.filter((o) => o.recommended);
  if (rec.length > 1) return 'At most one option can be recommended.';
  if (rec.length && !isSingleChoice(format))
    return 'Only a single-choice card can recommend an option.';
  const why = c.recommendedReason?.trim() ?? '';
  if (rec.length) {
    if (why.length < L.reason.min || why.length > L.reason.max)
      return 'The recommendation needs a one-line reason.';
  } else if (why) return 'A reason needs a recommended option.';
  const srcs = c.sources ?? [];
  if (srcs.length < L.sources.min || srcs.length > L.sources.max)
    return 'A card needs 1 to 5 source links.';
  for (const s of srcs) {
    if (!s.label?.trim() || s.label.length > L.sourceLabel.max)
      return 'Each source needs a label.';
    if (!goodLink(s.url ?? ''))
      return 'Sources must be https links or paths that start with /.';
  }
  return null;
}

/** The card, as far as answering it is concerned. */
export interface AnswerableCard {
  format: string;
  formatConfig?: DecisionFormatConfig | null;
  options: DecisionOption[];
  allowFreeText: boolean;
  allowNotSure: boolean;
}

/** What is wrong with an answer to this card, or null when it can be recorded. */
export function answerProblem(
  card: AnswerableCard,
  a: DecisionAnswer,
): string | null {
  const text = a.text?.trim() ?? '';
  if (text.length > DECISION_CARD_LIMITS.freeText.max)
    return 'The note is too long (2,000 characters at most).';
  if (
    a.confidence !== undefined &&
    !(Number.isFinite(a.confidence) && a.confidence >= 0 && a.confidence <= 1)
  )
    return 'How sure must be between 0 and 1.';
  if (a.notSure) return card.allowNotSure ? null : 'Pick one of the options.';
  const keys = new Set(card.options.map((o) => o.key));
  const empty =
    !a.optionKey &&
    !a.optionKeys?.length &&
    !a.order?.length &&
    a.value === undefined &&
    !a.allocation;
  if (empty) {
    if (text && card.allowFreeText) return null;
    return card.allowFreeText
      ? 'Write your answer (2,000 characters at most), or choose.'
      : 'Choose an answer.';
  }
  switch (card.format) {
    case 'pick_several': {
      const picked = a.optionKeys ?? [];
      if (!picked.length || picked.some((k) => !keys.has(k)))
        return 'Pick one or more options from this card.';
      if (new Set(picked).size !== picked.length) return 'Each option once.';
      const max = card.formatConfig?.maxPicks;
      return max && picked.length > max ? `Pick at most ${max}.` : null;
    }
    case 'rank': {
      const order = a.order ?? [];
      return order.length === keys.size &&
        new Set(order).size === order.length &&
        order.every((k) => keys.has(k))
        ? null
        : 'Put every option in order.';
    }
    case 'scale': {
      const min = card.formatConfig?.min ?? 1;
      const max = card.formatConfig?.max ?? 5;
      const v = Number(a.value);
      return Number.isInteger(v) && v >= min && v <= max
        ? null
        : `Choose a value from ${min} to ${max}.`;
    }
    case 'allocate': {
      const entries = Object.entries(a.allocation ?? {});
      if (entries.some(([k, p]) => !keys.has(k) || !(Number(p) >= 0)))
        return 'Points can only go to options on this card.';
      const total = entries.reduce((n, [, p]) => n + Number(p), 0);
      return Math.round(total) === 100 ? null : 'Points must add up to 100.';
    }
    default:
      return a.optionKey && keys.has(a.optionKey)
        ? null
        : 'That is not one of the options.';
  }
}

/** A card as the queue sees it, for ordering and the per-source cap. */
export interface QueueCard {
  id: string;
  source: string;
  priority: string;
  createdAt: Date;
  skippedAt: Date | null;
}

/**
 * The order a person decides in: cards never skipped first, then those skipped, in the order they
 * were skipped (back of the queue). Inside each group: blocking, normal, low, then oldest first.
 */
export function queueOrder<T extends QueueCard>(cards: T[]): T[] {
  return [...cards].sort((a, b) => {
    const sa = a.skippedAt ? a.skippedAt.getTime() : -Infinity;
    const sb = b.skippedAt ? b.skippedAt.getTime() : -Infinity;
    if (sa !== sb) return sa < sb ? -1 : 1;
    const pa = priorityRank(a.priority) - priorityRank(b.priority);
    if (pa) return pa;
    return (
      a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1)
    );
  });
}

/**
 * The cards a person is shown: the queue order, but no source shows more than `cap` at once. The
 * rest wait behind the cap and come into view as the shown ones are decided.
 */
export function visibleQueue<T extends QueueCard>(
  cards: T[],
  cap: number = DECISION_CARD_LIMITS.perSourceVisible,
): T[] {
  const shown = new Map<string, number>();
  return queueOrder(cards).filter((c) => {
    const n = shown.get(c.source) ?? 0;
    if (n >= cap) return false;
    shown.set(c.source, n + 1);
    return true;
  });
}
