/**
 * Decision cards: the rules, as pure code (Hub rule 3). A card an agent posts must carry what lets
 * a person decide in seconds: one recommended option with a reason, a consequence on every option,
 * and at least one source link. Vague asks are refused before they reach anyone.
 */

export const DECISION_CARD_SOURCES = [
  'strategy',
  'pm_agent',
  'bug_hunter',
  'hub_agent',
  'agents_v2',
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
  consequence: { min: 3, max: 300 },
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
  consequence: string;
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
  options: DecisionOption[];
  recommendedReason: string;
  sources: DecisionSource[];
  allowFreeText?: boolean;
  priority?: DecisionPriority;
}

export interface DecisionAnswer {
  optionKey?: string;
  text?: string;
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
  const opts = c.options ?? [];
  if (opts.length < L.options.min || opts.length > L.options.max)
    return 'A card needs 2 to 6 options.';
  const keys = new Set<string>();
  for (const o of opts) {
    if (!o.key?.trim() || o.key.length > L.key.max || keys.has(o.key))
      return 'Each option needs its own short key.';
    keys.add(o.key);
    if (!o.label?.trim() || o.label.length > L.label.max)
      return 'Each option needs a label of up to 120 characters.';
    const cons = o.consequence?.trim() ?? '';
    if (cons.length < L.consequence.min || cons.length > L.consequence.max)
      return `Option "${o.key}" must say what happens if it is chosen.`;
  }
  const rec = opts.filter((o) => o.recommended);
  if (rec.length !== 1) return 'Exactly one option must be recommended.';
  const why = c.recommendedReason?.trim() ?? '';
  if (why.length < L.reason.min || why.length > L.reason.max)
    return 'The recommendation needs a one-line reason.';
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

/** What is wrong with an answer to this card, or null when it can be recorded. */
export function answerProblem(
  card: { options: DecisionOption[]; allowFreeText: boolean },
  a: DecisionAnswer,
): string | null {
  const text = a.text?.trim() ?? '';
  if (a.optionKey) {
    if (!card.options.some((o) => o.key === a.optionKey))
      return 'That is not one of the options.';
    if (text.length > DECISION_CARD_LIMITS.freeText.max)
      return 'The note is too long (2,000 characters at most).';
    return null;
  }
  if (!card.allowFreeText) return 'Pick one of the options.';
  if (
    text.length < DECISION_CARD_LIMITS.freeText.min ||
    text.length > DECISION_CARD_LIMITS.freeText.max
  )
    return 'Write your answer (2,000 characters at most), or pick an option.';
  return null;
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
