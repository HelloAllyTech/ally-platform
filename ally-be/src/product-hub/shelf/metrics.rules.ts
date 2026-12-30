import {
  cleanReading,
  type MetricReading,
  type ReadProblem,
} from './metric-readings.rules';

/** 12-29: the metrics a PRD may promise to move. */
export interface HubMetric {
  id: string;
  name: string;
  unit: string;
  direction: 'up' | 'down';
  /** What it counts and where the number comes from. */
  how: string;
  goalId: string | null;
  /** Today's value: the newest measurement. Null: nobody has measured it yet. */
  value: number | null;
  measuredOn: string | null;
  /** What today's value is made of, in words. Only when it was asked for (a run that writes PRDs). */
  madeOf?: string;
}

/** 12-30: how a metric reads itself, for the Metrics page only. */
export interface HubMetricReadState {
  reading: MetricReading | null;
  readProblem: ReadProblem | null;
}

/** 12-30: the Strategy statement a metric measures, for the people who keep the metrics. */
export interface HubMetricGoal {
  section: string | null;
  /** What it says now; null once the statement is gone altogether. */
  statement: string | null;
  /** What it said when it was picked, if that differs or it has left the strategy. */
  was: string | null;
  /** Null: the strategy still says what it said. */
  changed: 'changed' | 'removed' | null;
}

export interface MetricGoalRow {
  was: string | null;
  statement: string | null;
  section: string | null;
  inForce: boolean;
}

const plain = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();

export function goalState(row: MetricGoalRow): HubMetricGoal {
  const { was, statement, section, inForce } = row;
  const changed = !inForce
    ? 'removed'
    : plain(was) !== plain(statement)
      ? 'changed'
      : null;
  return { section, statement, was: changed ? was : null, changed };
}

export const METRIC_LIMITS = {
  NAME_MAX: 120,
  UNIT_MAX: 40,
  HOW_MAX: 600,
  CURRENT_MAX: 40,
  /** Measurements shown per metric, newest first. */
  VALUES_MAX: 60,
} as const;

export interface MetricInput {
  name?: string;
  unit?: string;
  direction?: 'up' | 'down';
  how?: string;
  goalId?: string | null;
  /** Null: people add its values by hand. */
  reading?: MetricReading | null;
}

export class MetricRuleError extends Error {}

/** What is saved, tidied; throws with words the person can act on. */
export function cleanMetric(input: MetricInput, isNew: boolean): MetricInput {
  const out: MetricInput = {};
  if (input.name !== undefined || isNew) {
    out.name = (input.name ?? '').replace(/\s+/g, ' ').trim();
    if (!out.name) throw new MetricRuleError('Give the metric a name.');
    if (out.name.length > METRIC_LIMITS.NAME_MAX)
      throw new MetricRuleError('That name is too long.');
  }
  if (input.unit !== undefined)
    out.unit = input.unit.trim().slice(0, METRIC_LIMITS.UNIT_MAX);
  if (input.how !== undefined)
    out.how = input.how.trim().slice(0, METRIC_LIMITS.HOW_MAX);
  if (input.direction !== undefined) {
    if (!['up', 'down'].includes(input.direction))
      throw new MetricRuleError('Say whether it should go up or down.');
    out.direction = input.direction;
  }
  if (input.goalId !== undefined)
    out.goalId = input.goalId ? input.goalId.slice(0, 64) : null;
  if (input.reading !== undefined) {
    const r = input.reading === null ? null : cleanReading(input.reading);
    if (r && 'problem' in r) throw new MetricRuleError(r.problem);
    out.reading = r;
  }
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real day that isn't in the future (IST; `today` as YYYY-MM-DD). */
export function cleanMeasurement(
  value: unknown,
  measuredOn: unknown,
  today: string,
): { value: number; measuredOn: string } {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new MetricRuleError('Give the value as a number.');
  const day = measuredOn == null || measuredOn === '' ? today : measuredOn;
  if (
    typeof day !== 'string' ||
    !DAY.test(day) ||
    new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day
  )
    throw new MetricRuleError('Give the day it was measured.');
  if (day > today) throw new MetricRuleError("That day hasn't happened yet.");
  return { value, measuredOn: day };
}

export const istToday = (at = new Date()): string =>
  new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
