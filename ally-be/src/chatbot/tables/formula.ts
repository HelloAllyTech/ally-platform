import {
  type Condition,
  type ConditionContext,
  conditionProblem,
  matches,
  todayIn,
} from './condition';

/**
 * TE1 (ENGINE-SPEC §2 and §3.1): worked-out ("formula") and counted ("summary") columns. A formula
 * is data, a tree of registry functions over column names, never free text. It is worked out by
 * this one pure function, so the same row, the same linked rows and the same `now` always give the
 * same value by the same path (engine test 4).
 */

/** Rows of another list that point at this row through one of their relation fields. */
export interface LinkedRows {
  list: string;
  via: string;
}

export type Expr =
  | { column: string }
  | { value: number | string | boolean | null }
  | Formula;

export type Formula =
  | { fn: 'count_where'; of: LinkedRows; where?: Condition }
  | {
      fn: 'count_in_a_row';
      of: LinkedRows;
      where: Condition;
      order_by: string;
    }
  | { fn: 'at_least'; value: Expr; min: number }
  | { fn: 'equals'; a: Expr; b: Expr }
  | {
      fn: 'sum' | 'average' | 'min' | 'max';
      of: LinkedRows;
      column: string;
      where?: Condition;
    }
  | { fn: 'days_since' | 'hours_since'; column: string }
  | { fn: 'minutes_in_session'; from: string; to: string }
  | { fn: 'streak'; of: LinkedRows; column: string; where?: Condition }
  | { fn: 'is_empty'; column: string }
  | { fn: 'all' | 'any'; items: Expr[] }
  | { fn: 'not'; item: Expr };

export const FORMULA_FNS = [
  'count_where',
  'count_in_a_row',
  'at_least',
  'equals',
  'sum',
  'average',
  'min',
  'max',
  'days_since',
  'hours_since',
  'minutes_in_session',
  'streak',
  'is_empty',
  'all',
  'any',
  'not',
] as const;
export type FormulaFn = (typeof FORMULA_FNS)[number];

/**
 * A counted column: count, sum, average, min or max of a column across linked rows, optionally
 * taken from one of this row's own numbers ("seats left" = places − registrations not cancelled).
 */
export interface Summary {
  fn: 'count' | 'sum' | 'average' | 'min' | 'max';
  of: LinkedRows;
  column?: string;
  where?: Condition;
  subtract_from?: string;
}

export type Value = number | string | boolean | null;

export interface FormulaContext extends ConditionContext {
  row: Record<string, unknown>;
  /** Live (not deleted) rows of `of.list` whose `of.via` points at this row. */
  linked: (of: LinkedRows) => ReadonlyArray<Record<string, unknown>>;
}

export interface Worked {
  value: Value;
  /** The functions visited, in order: the path a test pins. */
  path: string[];
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v)))
    return Number(v);
  return null;
};

const truthy = (v: Value) => v !== null && v !== false && v !== 0 && v !== '';

const instant = (v: unknown): number | null => {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v.length === 10 ? `${v}T00:00:00Z` : v);
  return Number.isFinite(t) ? t : null;
};

function aggregate(
  fn: 'sum' | 'average' | 'min' | 'max',
  values: number[],
): number | null {
  if (!values.length) return fn === 'sum' ? 0 : null;
  switch (fn) {
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'average':
      return (
        Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) /
        100
      );
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
  }
}

function evalExpr(expr: Expr, ctx: FormulaContext, path: string[]): Value {
  if ('column' in expr && !('fn' in expr)) {
    const v = ctx.row[expr.column];
    return v === undefined ? null : (v as Value);
  }
  if ('value' in expr && !('fn' in expr)) return expr.value;
  return evalFormula(expr as Formula, ctx, path);
}

function evalFormula(f: Formula, ctx: FormulaContext, path: string[]): Value {
  path.push(f.fn);
  const rows = (of: LinkedRows, where?: Condition) =>
    ctx.linked(of).filter((r) => !where || matches(where, r, ctx));
  switch (f.fn) {
    case 'count_where':
      return rows(f.of, f.where).length;
    case 'count_in_a_row': {
      // The run of matching rows at the end, newest last by `order_by`.
      const ordered = [...ctx.linked(f.of)].sort((a, b) =>
        String(a[f.order_by] ?? '').localeCompare(String(b[f.order_by] ?? '')),
      );
      let run = 0;
      for (let i = ordered.length - 1; i >= 0; i--) {
        if (!matches(f.where, ordered[i], ctx)) break;
        run++;
      }
      return run;
    }
    case 'at_least': {
      const v = num(evalExpr(f.value, ctx, path));
      return v !== null && v >= f.min;
    }
    case 'equals': {
      const a = evalExpr(f.a, ctx, path);
      const b = evalExpr(f.b, ctx, path);
      return typeof a === 'string' && typeof b === 'string'
        ? a.trim().toLowerCase() === b.trim().toLowerCase()
        : a === b;
    }
    case 'sum':
    case 'average':
    case 'min':
    case 'max':
      return aggregate(
        f.fn,
        rows(f.of, f.where)
          .map((r) => num(r[f.column]))
          .filter((n): n is number => n !== null),
      );
    case 'days_since':
    case 'hours_since': {
      const t = instant(ctx.row[f.column]);
      if (t === null) return null;
      const ms = ctx.now.getTime() - t;
      return Math.floor(ms / (f.fn === 'days_since' ? 86_400_000 : 3_600_000));
    }
    case 'minutes_in_session': {
      const a = instant(ctx.row[f.from]);
      const b = instant(ctx.row[f.to]);
      return a === null || b === null ? null : Math.round((b - a) / 60_000);
    }
    case 'streak': {
      // Days in a row, ending today or yesterday, with at least one matching linked row.
      const days = new Set(
        rows(f.of, f.where)
          .map((r) => r[f.column])
          .filter((d): d is string => typeof d === 'string')
          .map((d) => d.slice(0, 10)),
      );
      const day = (offset: number) =>
        todayIn(new Date(ctx.now.getTime() - offset * 86_400_000), ctx.zone);
      const start = days.has(day(0)) ? 0 : days.has(day(1)) ? 1 : -1;
      if (start < 0) return 0;
      let n = 0;
      while (days.has(day(start + n))) n++;
      return n;
    }
    case 'is_empty': {
      const v = ctx.row[f.column];
      return v === null || v === undefined || v === '';
    }
    case 'all':
      return f.items.every((i) => truthy(evalExpr(i, ctx, path)));
    case 'any':
      return f.items.some((i) => truthy(evalExpr(i, ctx, path)));
    case 'not':
      return !truthy(evalExpr(f.item, ctx, path));
  }
}

/** A formula column's value, and the path taken. */
export function workOut(formula: Formula, ctx: FormulaContext): Worked {
  const path: string[] = [];
  return { value: evalFormula(formula, ctx, path), path };
}

/** A counted column's value. */
export function count(summary: Summary, ctx: FormulaContext): number | null {
  const rows = ctx
    .linked(summary.of)
    .filter((r) => !summary.where || matches(summary.where, r, ctx));
  const total =
    summary.fn === 'count'
      ? rows.length
      : aggregate(
          summary.fn,
          rows
            .map((r) => num(r[summary.column ?? '']))
            .filter((n): n is number => n !== null),
        );
  if (!summary.subtract_from) return total;
  const from = num(ctx.row[summary.subtract_from]);
  return from === null || total === null ? null : from - total;
}

/** The lists a formula or summary reads linked rows from. */
export function linksOf(def: Formula | Summary | Expr): LinkedRows[] {
  const out: LinkedRows[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as Record<string, unknown>;
    if (n.of && typeof n.of === 'object') out.push(n.of as LinkedRows);
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object' && v !== n.of) walk(v);
    }
  };
  walk(def);
  return out;
}

export interface Shape {
  /** This list's columns. */
  columns: ReadonlySet<string>;
  /** Other lists' columns, by list key, and which of them are relations to this list. */
  lists: ReadonlyMap<
    string,
    { columns: ReadonlySet<string>; pointsHere: ReadonlySet<string> }
  >;
}

/** Why a formula can't be saved, or null. Unknown functions, columns and links are refused. */
export function formulaProblem(
  f: unknown,
  shape: Shape,
  depth = 0,
): string | null {
  if (depth > 6) return 'A worked-out column can be at most 6 levels deep.';
  if (!f || typeof f !== 'object') return 'The formula is missing.';
  const n = f as Record<string, unknown>;
  if (!('fn' in n)) {
    if ('column' in n)
      return typeof n.column === 'string' && shape.columns.has(n.column)
        ? null
        : `There's no column "${String(n.column)}".`;
    if ('value' in n) return null;
    return 'The formula is missing.';
  }
  if (!FORMULA_FNS.includes(n.fn as FormulaFn))
    return `"${String(n.fn)}" isn't something Ally can work out.`;
  const linkProblem = (of: unknown): string | null => {
    const o = of as LinkedRows | undefined;
    const target = o && shape.lists.get(o.list);
    if (!target) return `There's no list "${String(o?.list)}".`;
    if (!target.pointsHere.has(o!.via))
      return `"${o!.via}" in ${o!.list} doesn't point at this list.`;
    return null;
  };
  const col = (c: unknown, inList?: unknown): string | null => {
    const cols = inList
      ? shape.lists.get((inList as LinkedRows).list)?.columns
      : shape.columns;
    return typeof c === 'string' && cols?.has(c)
      ? null
      : `There's no column "${String(c)}".`;
  };
  const cond = (c: unknown, of?: unknown) =>
    c === undefined
      ? null
      : conditionProblem(
          c,
          of
            ? shape.lists.get((of as LinkedRows).list)!.columns
            : shape.columns,
        );
  const sub = (e: unknown) => formulaProblem(e, shape, depth + 1);
  switch (n.fn as FormulaFn) {
    case 'count_where':
      return linkProblem(n.of) ?? cond(n.where, n.of);
    case 'count_in_a_row':
      return linkProblem(n.of) ?? cond(n.where, n.of) ?? col(n.order_by, n.of);
    case 'sum':
    case 'average':
    case 'min':
    case 'max':
    case 'streak':
      return linkProblem(n.of) ?? col(n.column, n.of) ?? cond(n.where, n.of);
    case 'at_least':
      return typeof n.min === 'number'
        ? sub(n.value)
        : '"at least" needs a number.';
    case 'equals':
      return sub(n.a) ?? sub(n.b);
    case 'days_since':
    case 'hours_since':
    case 'is_empty':
      return col(n.column);
    case 'minutes_in_session':
      return col(n.from) ?? col(n.to);
    case 'all':
    case 'any':
      return Array.isArray(n.items) && n.items.length
        ? (n.items.map(sub).find(Boolean) ?? null)
        : `"${String(n.fn)}" needs at least one part.`;
    case 'not':
      return sub(n.item);
  }
}

export function summaryProblem(s: unknown, shape: Shape): string | null {
  if (!s || typeof s !== 'object') return 'The count is missing.';
  const n = s as Record<string, unknown>;
  if (!['count', 'sum', 'average', 'min', 'max'].includes(String(n.fn)))
    return `"${String(n.fn)}" isn't a way to count.`;
  const p = formulaProblem(
    { fn: 'count_where', of: n.of, where: n.where },
    shape,
  );
  if (p) return p;
  if (n.fn !== 'count') {
    const cols = shape.lists.get((n.of as LinkedRows).list)!.columns;
    if (typeof n.column !== 'string' || !cols.has(n.column))
      return `There's no column "${String(n.column)}".`;
  }
  if (
    n.subtract_from !== undefined &&
    (typeof n.subtract_from !== 'string' || !shape.columns.has(n.subtract_from))
  )
    return `There's no column "${String(n.subtract_from)}".`;
  return null;
}
