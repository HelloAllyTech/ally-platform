/**
 * TE1 (ENGINE-SPEC §3.2): one condition evaluator, used by formulas, views, decide steps and
 * whens. Pure: the same row and the same `now` give the same answer.
 */

export type Scalar = string | number | boolean | null;

/** `{ today: true }` is the day of `now` in the bot's zone (a view of "coming up"). */
export type ConditionValue = Scalar | Scalar[] | { today: true };

export type ConditionOp =
  | 'is'
  | 'is_not'
  | 'at_least'
  | 'at_most'
  | 'is_empty'
  | 'is_set'
  | 'in';

export type Condition =
  | { column: string; op: ConditionOp; value?: ConditionValue }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export const CONDITION_OPS: readonly ConditionOp[] = [
  'is',
  'is_not',
  'at_least',
  'at_most',
  'is_empty',
  'is_set',
  'in',
];

export interface ConditionContext {
  now: Date;
  /** IANA zone for `{ today: true }`; UTC when not given. */
  zone?: string;
}

/** The calendar date of `now` in `zone`, as YYYY-MM-DD. */
export function todayIn(now: Date, zone = 'UTC'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const empty = (v: unknown) =>
  v === null ||
  v === undefined ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0);

const resolve = (
  value: ConditionValue | undefined,
  ctx: ConditionContext,
): Scalar | Scalar[] | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? todayIn(ctx.now, ctx.zone)
    : value;

/** Numbers compare as numbers; dates (YYYY-MM-DD or ISO) compare by their leading date or instant. */
function compare(a: unknown, b: unknown): number | null {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') {
    const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}/.test(s);
    if (isDate(a) && isDate(b)) {
      // A date against a date-time compares on the date alone.
      if (a.length === 10 || b.length === 10) {
        const x = a.slice(0, 10);
        const y = b.slice(0, 10);
        return x < y ? -1 : x > y ? 1 : 0;
      }
      return Date.parse(a) - Date.parse(b);
    }
    const x = Number(a);
    const y = Number(b);
    if (Number.isFinite(x) && Number.isFinite(y)) return x - y;
  }
  if (typeof a === 'number' && typeof b === 'string' && Number.isFinite(+b))
    return a - Number(b);
  return null;
}

const same = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string'
    ? a.trim().toLowerCase() === b.trim().toLowerCase()
    : a === b;

export function matches(
  condition: Condition,
  row: Record<string, unknown>,
  ctx: ConditionContext,
): boolean {
  if ('all' in condition)
    return condition.all.every((c) => matches(c, row, ctx));
  if ('any' in condition)
    return condition.any.some((c) => matches(c, row, ctx));
  if ('not' in condition) return !matches(condition.not, row, ctx);
  const actual = row[condition.column];
  const value = resolve(condition.value, ctx);
  switch (condition.op) {
    case 'is_empty':
      return empty(actual);
    case 'is_set':
      return !empty(actual);
    case 'is':
      return Array.isArray(actual)
        ? actual.some((a) => same(a, value))
        : same(actual, value);
    case 'is_not':
      return Array.isArray(actual)
        ? !actual.some((a) => same(a, value))
        : !same(actual, value);
    case 'in':
      return Array.isArray(value) && value.some((v) => same(actual, v));
    case 'at_least': {
      const c = compare(actual, value);
      return c !== null && c >= 0;
    }
    case 'at_most': {
      const c = compare(actual, value);
      return c !== null && c <= 0;
    }
  }
}

/** The columns a condition reads, for save checks. */
export function columnsOf(condition: Condition): string[] {
  if ('all' in condition) return condition.all.flatMap(columnsOf);
  if ('any' in condition) return condition.any.flatMap(columnsOf);
  if ('not' in condition) return columnsOf(condition.not);
  return [condition.column];
}

/** Why a condition can't be saved, or null. */
export function conditionProblem(
  condition: unknown,
  columns: ReadonlySet<string>,
  depth = 0,
): string | null {
  if (depth > 6) return 'A condition can be at most 6 levels deep.';
  if (!condition || typeof condition !== 'object')
    return 'A condition is missing.';
  const c = condition as Record<string, unknown>;
  for (const key of ['all', 'any'] as const) {
    if (key in c) {
      if (!Array.isArray(c[key]) || !(c[key] as unknown[]).length)
        return `"${key}" needs at least one condition.`;
      for (const inner of c[key] as unknown[]) {
        const p = conditionProblem(inner, columns, depth + 1);
        if (p) return p;
      }
      return null;
    }
  }
  if ('not' in c) return conditionProblem(c.not, columns, depth + 1);
  if (typeof c.column !== 'string' || !columns.has(c.column))
    return `There's no column "${String(c.column)}".`;
  if (!CONDITION_OPS.includes(c.op as ConditionOp))
    return `"${String(c.op)}" isn't a way to compare.`;
  return null;
}
