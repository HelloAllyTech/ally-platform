import type { HubMetric } from '../shelf/metrics.rules';

/** Invented examples: never a real metric, value or PRD. */
export const METRIC: HubMetric = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'People who finish setup',
  unit: '%',
  direction: 'up',
  how: 'Setups finished divided by setups started.',
  goalId: null,
  value: 40,
  measuredOn: '2026-12-01',
};

export const inDays = (n: number): string =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** What a run sends. */
export const rawPage = (over: Record<string, any> = {}) => ({
  bet: {
    build: 'a shorter setup',
    who: 'new operators',
    metricId: METRIC.id,
    from: 40,
    to: 55,
    by: inDays(90),
    because: 'most people stop at step three.',
    becauseRefs: ['s1'],
    collect: '',
    ...over.bet,
  },
  objection: {
    text: 'They may stop for another reason.',
    answer: 'Five notes name the step.',
    ...over.objection,
  },
  effort: { size: 'small', why: 'One screen.', ...over.effort },
  sees: over.sees ?? ['Setup has three steps instead of six.'],
  check: {
    kind: 'ab_test',
    why: 'Enough people start each week.',
    how: 'Half see the short setup for four weeks.',
    ...over.check,
  },
  critic:
    over.critic === undefined
      ? {
          model: 'gpt-5.4',
          believable: 'The drop is at one step.',
          objectionAnswered: '',
          notBuilt: '',
          checkable: 'The figure exists.',
        }
      : over.critic,
});

/** The bet on the number its own work moves. */
export const RESULT = {
  what: 'people who stop at step three',
  unit: '%',
  better: 'down' as const,
  from: 30,
  to: 15,
  sourceRef: 's1',
  collect: '',
};
export const directPage = (over: Record<string, any> = {}) =>
  rawPage({ bet: { to: null, result: { ...RESULT, ...over } } });
