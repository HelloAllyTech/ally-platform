import {
  type Condition,
  type ConditionContext,
  conditionProblem,
  matches,
} from './condition';
import type { Summary } from './formula';

/**
 * TE1 (ENGINE-SPEC §3.1): a view is a saved filter and sort over one list: on screen, as an
 * audience later (WA-B segments), and as what answers use first ("Current updates"). Pure.
 */
export interface ViewDefinition {
  where?: Condition;
  sort?: { column: string; dir: 'asc' | 'desc' };
}

export function applyView<T extends Record<string, unknown>>(
  rows: readonly T[],
  view: ViewDefinition,
  ctx: ConditionContext,
): T[] {
  const kept = view.where
    ? rows.filter((r) => matches(view.where!, r, ctx))
    : [...rows];
  if (!view.sort) return kept;
  const { column, dir } = view.sort;
  const sign = dir === 'desc' ? -1 : 1;
  return kept.sort((a, b) => {
    const x = a[column];
    const y = b[column];
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (
      sign *
      (typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y)))
    );
  });
}

export function viewProblem(
  view: unknown,
  columns: ReadonlySet<string>,
): string | null {
  if (!view || typeof view !== 'object') return 'The view is missing.';
  const v = view as ViewDefinition;
  if (v.where) {
    const p = conditionProblem(v.where, columns);
    if (p) return p;
  }
  if (v.sort) {
    if (!columns.has(v.sort.column))
      return `There's no column "${v.sort.column}".`;
    if (v.sort.dir !== 'asc' && v.sort.dir !== 'desc')
      return 'Sort either earliest first or latest first.';
  }
  return null;
}

/**
 * "How {column} is worked out", in owner words (TEXTS-TE1 §7). Bold is markdown, rendered by the
 * screen; labels come from the lists, never from code.
 */
export function describeSummary(
  s: Summary,
  labels: {
    column: (key: string) => string;
    listName: string;
    linkedColumn: (key: string) => string;
    whereWords?: string;
    item: string;
  },
): string {
  const what =
    s.fn === 'count'
      ? `**${labels.listName.toLowerCase()}**`
      : `the ${s.fn === 'average' ? 'average' : s.fn === 'sum' ? 'total' : s.fn === 'min' ? 'lowest' : 'highest'} **${labels.linkedColumn(s.column ?? '').toLowerCase()}** of **${labels.listName.toLowerCase()}**`;
  const tail = ` for this ${labels.item}${labels.whereWords ? ` ${labels.whereWords}` : ''}.`;
  return s.subtract_from
    ? `**${labels.column(s.subtract_from)}** minus ${what}${tail}`
    : `${s.fn === 'count' ? 'The number of ' : ''}${s.fn === 'count' ? what : what.charAt(0).toUpperCase() + what.slice(1)}${tail}`;
}

/** A view's sentence (TEXTS-TE1 §7 `lists.view.coming_up`). */
export function describeView(
  view: ViewDefinition,
  column: (key: string) => string,
): string {
  const parts: string[] = [];
  const w = view.where;
  if (w && 'column' in w) {
    const label = column(w.column).toLowerCase();
    const value =
      w.value && typeof w.value === 'object' && !Array.isArray(w.value)
        ? 'today'
        : String(w.value ?? '');
    const op = {
      is: `is ${value}`,
      is_not: `isn't ${value}`,
      at_least: `is ${value} or later`,
      at_most: `is ${value} or earlier`,
      is_empty: 'is empty',
      is_set: 'is filled in',
      in: `is one of ${Array.isArray(w.value) ? w.value.join(', ') : value}`,
    }[w.op];
    parts.push(`${label} ${op}`);
  } else if (w) {
    parts.push('matches its conditions');
  }
  if (view.sort)
    parts.push(view.sort.dir === 'asc' ? 'earliest first' : 'latest first');
  const text = parts.join(', ');
  return text
    ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
    : 'Everything.';
}
