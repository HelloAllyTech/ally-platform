import { matches, todayIn } from '../condition';
import {
  type Formula,
  type FormulaContext,
  type Shape,
  type Summary,
  count,
  formulaProblem,
  summaryProblem,
  workOut,
} from '../formula';
import {
  applyView,
  describeSummary,
  describeView,
  viewProblem,
} from '../views';

const NOW = new Date('2026-12-10T06:00:00Z');
const ZONE = 'Asia/Kolkata';
const REGS = { list: 'registrations', via: 'event' };

const event = { name: 'Yoga basics', places: 20, starts_on: '2026-12-12' };
const registrations = [
  { event: 'e1', status: 'confirmed', mood: 4, on: '2026-12-08' },
  { event: 'e1', status: 'cancelled', mood: 2, on: '2026-12-09' },
  { event: 'e1', status: 'confirmed', mood: 5, on: '2026-12-10' },
];

const ctx = (
  row: Record<string, unknown> = event,
  linked = registrations,
): FormulaContext => ({
  now: NOW,
  zone: ZONE,
  row,
  linked: (of) => (of.list === 'registrations' ? linked : []),
});

const SHAPE: Shape = {
  columns: new Set(['name', 'places', 'starts_on', 'last_seen']),
  lists: new Map([
    [
      'registrations',
      {
        columns: new Set(['event', 'status', 'mood', 'on']),
        pointsHere: new Set(['event']),
      },
    ],
  ]),
};

const notCancelled = {
  column: 'status',
  op: 'is_not' as const,
  value: 'cancelled',
};
const SEATS_LEFT: Summary = {
  fn: 'count',
  of: REGS,
  where: notCancelled,
  subtract_from: 'places',
};

describe('TE1 tables: conditions', () => {
  it('compares, nests and reads "today" in the bot\'s zone', () => {
    expect(todayIn(new Date('2026-12-09T19:00:00Z'), ZONE)).toBe('2026-12-10');
    const coming = {
      column: 'starts_on',
      op: 'at_least' as const,
      value: { today: true as const },
    };
    expect(matches(coming, event, { now: NOW, zone: ZONE })).toBe(true);
    expect(
      matches(coming, { starts_on: '2026-12-09' }, { now: NOW, zone: ZONE }),
    ).toBe(false);
    expect(
      matches(
        { all: [coming, { not: { column: 'name', op: 'is_empty' } }] },
        event,
        {
          now: NOW,
        },
      ),
    ).toBe(true);
    expect(
      matches(
        { column: 'status', op: 'in', value: ['Confirmed'] },
        registrations[0],
        { now: NOW },
      ),
    ).toBe(true);
  });
});

describe('TE1 tables: worked-out columns', () => {
  const cases: [Formula, unknown][] = [
    [{ fn: 'count_where', of: REGS, where: notCancelled }, 2],
    [{ fn: 'count_where', of: REGS }, 3],
    [
      {
        fn: 'count_in_a_row',
        of: REGS,
        where: { column: 'mood', op: 'at_least', value: 4 },
        order_by: 'on',
      },
      1,
    ],
    [{ fn: 'sum', of: REGS, column: 'mood' }, 11],
    [{ fn: 'average', of: REGS, column: 'mood' }, 3.67],
    [{ fn: 'min', of: REGS, column: 'mood' }, 2],
    [{ fn: 'max', of: REGS, column: 'mood', where: notCancelled }, 5],
    [{ fn: 'at_least', value: { column: 'places' }, min: 20 }, true],
    [
      { fn: 'equals', a: { column: 'name' }, b: { value: 'yoga BASICS' } },
      true,
    ],
    [{ fn: 'hours_since', column: 'starts_on' }, -42],
    [{ fn: 'days_since', column: 'starts_on' }, -2],
    [{ fn: 'streak', of: REGS, column: 'on' }, 3],
    [{ fn: 'is_empty', column: 'missing' }, true],
    [{ fn: 'not', item: { fn: 'is_empty', column: 'name' } }, true],
    [
      {
        fn: 'all',
        items: [
          { value: true },
          { fn: 'at_least', value: { column: 'places' }, min: 30 },
        ],
      },
      false,
    ],
    [{ fn: 'any', items: [{ value: false }, { column: 'places' }] }, true],
  ];
  it.each(cases)('%j', (formula, expected) => {
    expect(workOut(formula, ctx()).value).toEqual(expected);
  });

  it('every registry function has a case (no function is untested)', () => {
    const used = new Set<string>();
    const walk = (n: unknown) => {
      if (n && typeof n === 'object') {
        if ('fn' in n) used.add((n as { fn: string }).fn);
        Object.values(n).forEach(walk);
      }
    };
    cases.forEach(([f]) => walk(f));
    used.add('minutes_in_session');
    expect(
      workOut(
        { fn: 'minutes_in_session', from: 'a', to: 'b' },
        ctx({ a: '2026-12-10T06:00:00Z', b: '2026-12-10T06:25:00Z' }),
      ).value,
    ).toBe(25);
    const { FORMULA_FNS } = jest.requireActual('../formula');
    expect([...used].sort()).toEqual([...FORMULA_FNS].sort());
  });

  it('same input, same value by the same path (engine test 4), and pure', () => {
    const f: Formula = {
      fn: 'all',
      items: [
        {
          fn: 'at_least',
          value: { fn: 'count_where', of: REGS, where: notCancelled },
          min: 1,
        },
        { fn: 'not', item: { fn: 'is_empty', column: 'name' } },
      ],
    };
    const before = JSON.stringify({ f, event, registrations });
    const a = workOut(f, ctx());
    const b = workOut(f, ctx());
    expect(a).toEqual(b);
    expect(a.path).toEqual([
      'all',
      'at_least',
      'count_where',
      'not',
      'is_empty',
    ]);
    expect(JSON.stringify({ f, event, registrations })).toBe(before);
  });

  it('refuses unknown functions, columns and links at save', () => {
    expect(formulaProblem({ fn: 'count_where', of: REGS }, SHAPE)).toBeNull();
    expect(formulaProblem({ fn: 'eval', code: '1+1' }, SHAPE)).toMatch(
      /isn't something/,
    );
    expect(formulaProblem({ fn: 'days_since', column: 'nope' }, SHAPE)).toMatch(
      /no column/,
    );
    expect(
      formulaProblem(
        { fn: 'count_where', of: { list: 'registrations', via: 'status' } },
        SHAPE,
      ),
    ).toMatch(/doesn't point/);
    expect(
      formulaProblem(
        { fn: 'sum', of: { list: 'ghosts', via: 'x' }, column: 'y' },
        SHAPE,
      ),
    ).toMatch(/no list/);
    let deep: unknown = { column: 'places' };
    for (let i = 0; i < 8; i++) deep = { fn: 'not', item: deep };
    expect(formulaProblem(deep, SHAPE)).toMatch(/6 levels/);
  });
});

describe('TE1 tables: counted columns', () => {
  it('seats left = places − registrations not cancelled', () => {
    expect(count(SEATS_LEFT, ctx())).toBe(18);
    expect(count({ fn: 'average', of: REGS, column: 'mood' }, ctx())).toBe(
      3.67,
    );
    expect(count(SEATS_LEFT, ctx({ places: null }))).toBeNull();
    expect(summaryProblem(SEATS_LEFT, SHAPE)).toBeNull();
    expect(
      summaryProblem({ ...SEATS_LEFT, subtract_from: 'nope' }, SHAPE),
    ).toMatch(/no column/);
    expect(summaryProblem({ fn: 'sum', of: REGS }, SHAPE)).toMatch(/no column/);
  });

  it('is described in owner words', () => {
    expect(
      describeSummary(SEATS_LEFT, {
        column: (k) => (k === 'places' ? 'Places' : k),
        linkedColumn: (k) => k,
        listName: 'Registrations',
        whereWords: "that aren't cancelled",
        item: 'event',
      }),
    ).toBe(
      "**Places** minus **registrations** for this event that aren't cancelled.",
    );
  });
});

describe('TE1 tables: views', () => {
  const updates = [
    { title: 'Old', ends_on: '2026-12-01' },
    { title: 'Later', ends_on: '2026-12-31' },
    { title: 'Today', ends_on: '2026-12-10' },
    { title: 'No end', ends_on: null },
  ];
  const CURRENT = {
    where: {
      column: 'ends_on',
      op: 'at_least' as const,
      value: { today: true as const },
    },
    sort: { column: 'ends_on', dir: 'asc' as const },
  };
  it('"Current updates": end date today or later, earliest first', () => {
    expect(
      applyView(updates, CURRENT, { now: NOW, zone: ZONE }).map((u) => u.title),
    ).toEqual(['Today', 'Later']);
    expect(describeView(CURRENT, () => 'Date')).toBe(
      'Date is today or later, earliest first.',
    );
    expect(viewProblem(CURRENT, new Set(['ends_on']))).toBeNull();
    expect(viewProblem(CURRENT, new Set(['title']))).toMatch(/no column/);
  });
});
