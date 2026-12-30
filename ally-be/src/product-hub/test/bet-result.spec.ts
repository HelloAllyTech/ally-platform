import { cardProblem } from '../decision-cards/decision-cards.rules';
import {
  askReport,
  betResult,
  dueOn,
  pastBet,
  type MetricDay,
} from '../outcomes/bet-result.rules';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import { outcomeCard } from '../outcomes/outcomes.rules';
import type { OnePage } from '../shelf/one-page.rules';
import { METRIC, rawPage } from './shelf.fixtures';

/** 12-30 (owner): whether a released PRD's bet paid off. Invented numbers throughout. */
const page = (over: Record<string, any> = {}, metric = {}): OnePage =>
  ({
    ...rawPage({
      ...over,
      bet: { by: '2027-03-31', ...over.bet },
      check: { kind: 'before_after', ...over.check },
    }),
    metric: { ...METRIC, ...metric },
  }) as unknown as OnePage;
const RELEASED = new Date('2027-01-10T06:00:00Z');
const day = (measuredOn: string, value: number): MetricDay => ({
  measuredOn,
  value,
});
const read = (
  days: MetricDay[],
  over: {
    page?: OnePage;
    releasedAt?: Date | null;
    answer?: any;
    now?: string;
  } = {},
) =>
  betResult(
    {
      page: over.page ?? page(),
      releasedAt: over.releasedAt === undefined ? RELEASED : over.releasedAt,
      answer: over.answer ?? null,
    },
    days,
    new Date(over.now ?? '2027-04-02T06:00:00Z'),
  );

describe('the day it is read', () => {
  it('is the day the bet named, or four weeks after a late release', () => {
    expect(dueOn(page(), RELEASED)).toBe('2027-03-31');
    expect(dueOn(page(), new Date('2027-03-20T06:00:00Z'))).toBe('2027-04-17');
  });

  it('counts the release day as India has it', () => {
    expect(
      dueOn(
        page({ bet: { by: '2027-01-01' } }),
        new Date('2027-01-10T20:00:00Z'),
      ),
    ).toBe('2027-02-08');
  });
});

describe('the result', () => {
  it('starts at the release', () => {
    expect(read([], { releasedAt: null })).toMatchObject({
      state: 'not_released',
      verdict: null,
    });
    expect(
      read([day('2027-01-05', 41), day('2027-03-30', 60)], {
        now: '2027-03-30T06:00:00Z',
      }),
    ).toMatchObject({ state: 'running', verdict: null, after: null });
  });

  // The PRD promised 40 to 55: 15 points. It was 42 when released.
  it.each([
    [57, 'worked', 'It moved 15 points of the 15 promised.'],
    [46, 'partly', 'It moved 4 points of the 15 promised.'],
    [45, 'no', 'It moved 3 points of the 15 promised.'],
    [42, 'no', 'It did not move.'],
    [38, 'no', 'It moved the wrong way.'],
  ])('is decided by the numbers: %s is %s', (value, verdict, why) => {
    expect(
      read([
        day('2026-12-01', 40),
        day('2027-01-09', 42),
        day('2027-04-01', value),
      ]),
    ).toMatchObject({
      state: 'done',
      verdict,
      why,
      before: { value: 42 },
      after: { value, measuredOn: '2027-04-01' },
    });
  });

  it('reads a metric that should go down the same way', () => {
    const down = page(
      { bet: { from: 10, to: 6 } },
      { direction: 'down', value: 10 },
    );
    expect(
      read([day('2027-01-01', 10), day('2027-04-01', 5)], { page: down })
        .verdict,
    ).toBe('worked');
    expect(
      read([day('2027-01-01', 10), day('2027-04-01', 12)], { page: down }).why,
    ).toBe('It moved the wrong way.');
  });

  it('is not judged again by a later value', () => {
    expect(
      read(
        [day('2027-01-09', 42), day('2027-04-01', 57), day('2027-06-01', 20)],
        {
          now: '2027-06-02T06:00:00Z',
        },
      ).verdict,
    ).toBe('worked');
  });

  it('starts from the PRD’s own value when none was measured before the release', () => {
    expect(read([day('2027-04-01', 55)])).toMatchObject({
      verdict: 'worked',
      before: { value: 40, measuredOn: METRIC.measuredOn },
    });
  });

  it('waits four weeks for a value, then says it can’t tell', () => {
    expect(read([day('2027-01-09', 42)])).toMatchObject({
      state: 'waiting_value',
      verdict: null,
    });
    expect(
      read([day('2027-01-09', 42)], { now: '2027-04-28T06:00:00Z' }),
    ).toMatchObject({ state: 'done', verdict: 'cant_tell' });
  });

  it('can’t tell without a value before, or a number to reach', () => {
    const unmeasured = page({ bet: { from: null, to: null } }, { value: null });
    expect(read([day('2027-04-01', 9)], { page: unmeasured }).why).toContain(
      'no value before the release',
    );
    expect(
      read([day('2027-01-01', 5), day('2027-04-01', 9)], { page: unmeasured }),
    ).toMatchObject({
      verdict: 'cant_tell',
      why: 'The PRD named no number to reach.',
    });
  });

  it('takes an A/B test’s winner from its builder, never from the whole metric', () => {
    const test = page({ check: { kind: 'ab_test' } });
    const days = [day('2027-01-09', 42), day('2027-04-01', 90)];
    expect(read(days, { page: test })).toMatchObject({
      state: 'waiting_value',
      verdict: null,
    });
    expect(read(days, { page: test, answer: 'yes' }).verdict).toBe('worked');
    expect(read(days, { page: test, answer: 'no' }).verdict).toBe('no');
    expect(read(days, { page: test, answer: 'partly' }).verdict).toBe(
      'cant_tell',
    );
  });

  it('is not changed by what the builder thinks', () => {
    expect(
      read([day('2027-01-09', 42), day('2027-04-01', 42)], { answer: 'yes' })
        .verdict,
    ).toBe('no');
  });
});

describe('the report', () => {
  it('is asked for once the value is there, or two weeks late without one', () => {
    const ask = (days: MetricDay[], now: string) =>
      askReport(read(days, { now }), page(), new Date(now));
    expect(ask([day('2027-04-01', 50)], '2027-03-30T06:00:00Z')).toBe(false);
    expect(ask([], '2027-04-02T06:00:00Z')).toBe(false);
    expect(ask([day('2027-04-01', 50)], '2027-04-02T06:00:00Z')).toBe(true);
    expect(ask([], '2027-04-14T06:00:00Z')).toBe(true);
  });

  const facts = {
    id: 'k1',
    round: 1,
    code: 'OPP-0001',
    title: 'A shorter setup',
    problem: 'People stop at step three.',
    releasedAt: RELEASED,
    figureBefore: null,
    figureAfter: null,
  };

  it('shows the bet and what the numbers say', () => {
    const c = outcomeCard(
      {
        ...facts,
        bet: {
          page: page(),
          result: read([day('2027-01-09', 42), day('2027-04-01', 46)]),
        },
      },
      1,
    );
    expect(cardProblem(c)).toBeNull();
    expect(c.context).toContain('Before (9 Jan): 42%');
    expect(c.context).toContain('Now (1 Apr): 46%');
    expect(c.context).toContain(
      'It partly paid off. It moved 4 points of the 15 promised.',
    );
    expect(c.context).not.toContain('No figure');
  });

  it('asks who won a test, and says what follows', () => {
    const test = page({ check: { kind: 'ab_test' } });
    const c = outcomeCard(
      { ...facts, bet: { page: test, result: read([], { page: test }) } },
      1,
    );
    expect(cardProblem(c)).toBeNull();
    expect(c.title).toBe('What did the test show? A shorter setup');
    expect(c.options.map((o) => [o.key, o.label])).toEqual([
      ['yes', 'The change won'],
      ['partly', 'No clear winner'],
      ['no', 'The change lost'],
      ['too_early', 'It is still running'],
    ]);
  });
});

describe('what the agent and the shelf read', () => {
  const bet = (
    code: string,
    value: number | null,
    releasedAt: Date | null = RELEASED,
  ) => ({
    opportunityId: code,
    code,
    title: code,
    page: page({}, { id: code }),
    releasedAt,
    answer: null,
    note: 'Fewer people came.',
    value,
  });
  const make = (bets: ReturnType<typeof bet>[]) =>
    new HubBetResultsService({
      bets: async () => bets as never,
      days: async () =>
        new Map(
          bets.map((b) => [
            b.code,
            b.value === null
              ? []
              : [day('2027-01-09', 40), day('2027-04-01', b.value)],
          ]),
        ),
      decided: async () => ({ approved: 5, rejected: 3 }),
    });
  const NOW = new Date('2027-05-10T06:00:00Z');
  const all = [bet('a', 60), bet('b', 41), bet('c', null), bet('d', 60, null)];

  it('keeps yeses and pay-offs apart, and "can’t tell" out of both', async () => {
    expect(await make(all).record(NOW)).toEqual({
      approved: 5,
      decided: 8,
      judged: 2,
      paidOff: 1,
      cantTell: 1,
    });
  });

  it('tells the agent only results that are in, with the builder’s words', async () => {
    const past = await make(all).past(NOW);
    expect(past.map((p) => [p.opportunityId, p.result])).toEqual([
      ['a', 'worked'],
      ['b', 'no'],
      ['c', 'cant_tell'],
    ]);
    expect(past[1]).toMatchObject({
      promised:
        'From 40% to 55% by 2027-03-31, because most people stop at step three.',
      happened: 'From 40% to 41%. It moved 1 points of the 15 promised.',
      report: 'Fewer people came.',
    });
  });

  it('says so when the bet had no numbers', () => {
    const p = page({ bet: { from: null, to: null } }, { value: null });
    const b = { ...bet('a', null), page: p };
    expect(pastBet(b, read([], { page: p })).promised).toBe(
      'It should go up by 2027-03-31.',
    );
  });
});
