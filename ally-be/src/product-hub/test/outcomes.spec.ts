import type { AnalyticsTotalsAnswer } from 'src/analytics-agent/service/analytics-agent.service';
import { cardProblem } from '../decision-cards/decision-cards.rules';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import type { OutcomeFigure } from '../outcomes/outcomes.constants';
import {
  figureFrom,
  figureQuestion,
  outcomeCard,
  type OutcomeCardFacts,
} from '../outcomes/outcomes.rules';
import { HubOutcomesService } from '../outcomes/outcomes.service';
import type {
  OpenOutcomeCheck,
  OutcomeStorePort,
} from '../outcomes/outcomes.store';
import { betResult } from '../outcomes/bet-result.rules';
import type { OnePage } from '../shelf/one-page.rules';
import { METRIC, rawPage } from './shelf.fixtures';
import { MemoryCards } from './decision-cards.fake';

/** What became of accepted proposals (12-25, owner): the figures, who is asked, each answer. */
const LEADER = 1;
const OWNER = 2;
const OWNER2 = 3;
const MONDAY = new Date('2026-12-21T04:00:00Z');
const NEXT_DAY = new Date('2026-12-22T04:00:00Z');
const THURSDAY = new Date('2026-12-24T04:00:00Z');

const figure = (value: string | null, at = MONDAY): OutcomeFigure => ({
  value,
  source: value ? 'Analytics' : null,
  at: at.toISOString(),
  why: value ? null : 'Analytics has no figure for this.',
});
const facts = (over: Partial<OutcomeCardFacts> = {}): OutcomeCardFacts => ({
  id: 'k1',
  round: 1,
  code: 'OPP-0001',
  title: 'Export scores by email',
  problem: 'Trainers copy scores by hand. It takes an hour.',
  releasedAt: new Date('2026-11-20T04:00:00Z'),
  figureBefore: figure('exports: 12', new Date('2026-11-02T04:00:00Z')),
  figureAfter: figure('exports: 40'),
  ...over,
});
const totals = (...lines: string[]): AnalyticsTotalsAnswer => ({
  ok: true,
  lines,
  sql: 'SELECT 1',
});

describe('the figure', () => {
  it('is only what the lookup returned: one row of numbers', () => {
    expect(
      figureFrom(totals('exports: 12, people: 9, since: 2026-11-23'), MONDAY),
    ).toEqual({
      value: 'exports: 12, people: 9, since: 2026-11-23',
      source: 'Analytics',
      at: MONDAY.toISOString(),
      why: null,
      sql: 'SELECT 1',
    });
  });

  it.each([
    ['a refusal', { ok: false, reason: 'column x' } as const],
    ['no rows', totals()],
    ['a breakdown', totals('exports: 1', 'exports: 2')],
    ['a row with a name in it', totals('organisation: Example, exports: 3')],
    ['an empty cell', totals('average: none')],
    ['only a date', totals('since: 2026-11-23')],
  ])('is none for %s, in plain words', (_name, out) => {
    expect(figureFrom(out, MONDAY)).toMatchObject({
      value: null,
      source: null,
      why: 'Analytics has no figure for this.',
    });
  });

  it('is withheld when it is about too few people', () => {
    expect(
      figureFrom(totals('fewer than 5 people, figures withheld'), MONDAY),
    ).toMatchObject({ value: null, why: 'Too few people to show a figure.' });
  });

  it('is asked for without contact details', () => {
    expect(figureQuestion('Exports by a@example.com rise')).not.toContain('@');
  });
});

describe('the card', () => {
  it('shows the problem, the release and both figures, and recommends nothing', () => {
    const c = outcomeCard(facts(), LEADER);
    expect(cardProblem(c)).toBeNull();
    expect(c.title).toBe('Did this solve the problem? Export scores by email');
    expect(c.context).toBe(
      [
        'Problem: Trainers copy scores by hand.',
        'Released 20 Nov.',
        'Before (Analytics, 2 Nov): exports: 12',
        'Now (Analytics, 21 Dec): exports: 40',
        'Other things may have changed the figure too.',
      ].join('\n'),
    );
    expect(c.options.map((o) => o.label)).toEqual([
      'Yes',
      'Partly',
      'No',
      'Too early to tell',
    ]);
    expect(c.options.some((o) => o.recommended)).toBe(false);
  });

  it('says "No figure" plainly, and is valid with the longest words', () => {
    const c = outcomeCard(
      facts({
        title: 'x'.repeat(300),
        problem: 'y'.repeat(5000),
        figureBefore: null,
        figureAfter: figure(null),
      }),
      LEADER,
    );
    expect(cardProblem(c)).toBeNull();
    expect(c.context).toContain('Before: No figure.\n');
    expect(c.context).toContain(
      'Now: No figure. Analytics has no figure for this.',
    );
    expect(c.context).not.toContain('Other things');
  });

  it('says what "Too early" means each time', () => {
    const early = (round: number) =>
      outcomeCard(facts({ round }), LEADER).options[3].consequence;
    expect(early(1)).toBe('It is asked once more in 4 weeks.');
    expect(early(2)).toBe("It isn't asked again.");
  });
});

/** One open question; the due rule itself is SQL (outcomes.pg.spec.ts). */
const make = (
  o: {
    hub?: number[];
    owners?: number[];
    check?: Partial<OpenOutcomeCheck>;
    bets?: object;
  } = {},
) => {
  const holders = new Set(o.hub ?? [LEADER, OWNER, OWNER2]);
  const toggles = { hasToggle: async (id: number) => holders.has(id) } as never;
  const cardStore = new MemoryCards();
  const cards = new DecisionCardsService(cardStore, toggles);
  const row: OpenOutcomeCheck = {
    ...facts(),
    figureAfter: null,
    askedUserIds: [],
    movedAt: MONDAY,
    leaderUserId: LEADER,
    live: true,
    ...o.check,
  };
  const rows = [row];
  const by = (id: string) => rows.find((r) => r.id === id)!;
  const store = {
    toCapture: jest.fn(
      async (): Promise<{ signal: string | null } | null> => ({
        signal: 'Exports a month rise',
      }),
    ),
    saveBefore: jest.fn(async () => undefined),
    openDue: jest.fn(async () => undefined),
    open: async () => rows.map((r) => ({ ...r })),
    saveAfter: jest.fn(
      async (id: string, f: OutcomeFigure) => (by(id).figureAfter ??= f),
    ),
    ask: jest.fn(
      async (
        id: string,
        _was: number[],
        to: number[],
        now: Date,
      ): Promise<boolean> => {
        Object.assign(by(id), { askedUserIds: to, movedAt: now });
        return true;
      },
    ),
    settle: jest.fn(async (id: string): Promise<number[] | null> => {
      const i = rows.findIndex((r) => r.id === id);
      return i < 0 ? null : rows.splice(i, 1)[0].askedUserIds;
    }),
    withdraw: jest.fn(async (id: string) => {
      rows.splice(
        rows.findIndex((r) => r.id === id),
        1,
      );
    }),
    of: async () => [],
    reminderWorkingDays: async () => 2,
  } satisfies OutcomeStorePort;
  const askTotals = jest.fn(async () => totals('exports: 40'));
  const repeatTotals = jest.fn(async () => totals('exports: 55'));
  const service = new HubOutcomesService(
    store,
    cards,
    { ownerIds: async () => o.owners ?? [OWNER, OWNER2] },
    toggles,
    { askTotals, repeatTotals } as never,
    o.bets as never,
  );
  service.onModuleInit();
  const open = () => cardStore.rows.filter((c) => c.status === 'open');
  return {
    service,
    store,
    rows,
    askTotals,
    repeatTotals,
    holders,
    asked: () => open().map((c) => c.recipientUserId),
    answer: (userId: number, a: { optionKey?: string; text?: string }) =>
      cards.answer(
        userId,
        open().find((c) => c.recipientUserId === userId)!.id,
        a,
      ),
  };
};

describe('one with a bet (12-30)', () => {
  const page = {
    ...rawPage({ check: { kind: 'before_after' }, bet: { by: '2026-12-20' } }),
    metric: METRIC,
  } as unknown as OnePage;
  const withBet = (value: number | null) => {
    const bets = {
      one: async (_id: string, now: Date) => ({
        bet: { page },
        result: betResult(
          { page, releasedAt: facts().releasedAt, answer: null },
          value === null ? [] : [{ value, measuredOn: '2026-12-20' }],
          now,
        ),
      }),
    };
    return make({ check: { opportunityId: 'o1', page }, bets });
  };

  it('is asked with what the metric did, and looks no figure up', async () => {
    const t = withBet(50);
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([LEADER]);
    expect(t.repeatTotals).not.toHaveBeenCalled();
    expect(t.store.saveAfter).not.toHaveBeenCalled();
  });

  it('waits for a value, but not for ever', async () => {
    const t = withBet(null);
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([]);
    expect(t.store.ask).not.toHaveBeenCalled();
    await t.service.advance(new Date('2027-01-05T04:00:00Z'));
    expect(t.asked()).toEqual([LEADER]);
  });
});

describe('the figure at the accept', () => {
  it('saves what the lookup found', async () => {
    const t = make();
    await t.service.captureBefore('o1');
    expect(t.store.saveBefore).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({ value: 'exports: 40', source: 'Analytics' }),
    );
  });

  it('says why when there is none, and never fails the accept', async () => {
    const t = make();
    t.askTotals.mockRejectedValueOnce(new Error('down'));
    await t.service.captureBefore('o1');
    t.store.toCapture.mockResolvedValueOnce({ signal: null });
    await t.service.captureBefore('o1');
    expect(
      (t.store.saveBefore.mock.calls as unknown[][]).map(
        (c) => (c[1] as OutcomeFigure).why,
      ),
    ).toEqual([
      "The figure couldn't be looked up.",
      'The proposal names no success signal.',
    ]);
    t.store.toCapture.mockRejectedValueOnce(new Error('db'));
    await expect(t.service.captureBefore('o1')).resolves.toBeUndefined();
  });

  it('looks nothing up for one the agent did not propose', async () => {
    const t = make();
    t.store.toCapture.mockResolvedValueOnce(null);
    await t.service.captureBefore('o1');
    expect(t.askTotals).not.toHaveBeenCalled();
    expect(t.store.saveBefore).not.toHaveBeenCalled();
  });
});

describe('the figure after release', () => {
  const SQL =
    "SELECT count(*) AS exports FROM x WHERE at > now() - interval '28 days'";
  const before = (sql?: string) => ({
    ...figure('exports: 12'),
    ...(sql ? { sql } : {}),
  });

  it('runs the query of the figure before, never a new one', async () => {
    const t = make({ check: { figureBefore: before(SQL) } });
    await t.service.advance(MONDAY);
    expect(t.repeatTotals).toHaveBeenCalledWith(SQL);
    expect(t.askTotals).not.toHaveBeenCalled();
    expect(t.rows[0].figureAfter?.value).toBe('exports: 55');
  });

  it.each([
    ['no query was saved', before()],
    ['its period stands still', before(SQL.replace('now()', "'2026-11-02'"))],
    ['there was no figure', { ...figure(null), sql: SQL }],
  ])('says there is none to compare when %s', async (_n, figureBefore) => {
    const t = make({ check: { figureBefore } });
    await t.service.advance(MONDAY);
    expect(t.repeatTotals).not.toHaveBeenCalled();
    expect(t.rows[0].figureAfter).toMatchObject({
      value: null,
      why: 'There is no figure to compare with.',
    });
  });

  it('says so when the query no longer runs', async () => {
    const t = make({ check: { figureBefore: before(SQL) } });
    t.repeatTotals.mockResolvedValueOnce({
      ok: false,
      reason: 'gone',
    } as never);
    await t.service.advance(MONDAY);
    expect(t.rows[0].figureAfter?.value).toBeNull();
  });
});

describe('who is asked', () => {
  it('looks for releases four weeks old, and asks the leader once', async () => {
    const t = make();
    await t.service.advance(MONDAY);
    await t.service.advance(NEXT_DAY);
    expect(t.store.openDue).toHaveBeenCalledWith(
      new Date('2026-11-23T04:00:00Z'),
      MONDAY,
    );
    expect(t.asked()).toEqual([LEADER]);
    expect(t.askTotals).not.toHaveBeenCalled();
  });

  it.each([
    ['has no leader', { check: { leaderUserId: null } }],
    ['has a leader without the Hub', { hub: [OWNER, OWNER2] }],
  ])('asks the product owners when it %s', async (_n, o) => {
    const t = make(o);
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([OWNER, OWNER2]);
  });

  it('moves on to the product owners after the wait, once', async () => {
    const t = make();
    await t.service.advance(MONDAY);
    await t.service.advance(THURSDAY);
    await t.service.advance(new Date('2026-12-30T04:00:00Z'));
    expect(t.asked()).toEqual([OWNER, OWNER2]);
    expect(t.store.ask).toHaveBeenCalledTimes(2);
  });

  it('moves on at once when the leader loses the Hub', async () => {
    const t = make();
    await t.service.advance(MONDAY);
    t.holders.delete(LEADER);
    await t.service.advance(NEXT_DAY);
    expect(t.asked()).toEqual([OWNER, OWNER2]);
  });

  it('leaves a leader who is a product owner their card', async () => {
    const t = make({ owners: [LEADER, OWNER] });
    await t.service.advance(MONDAY);
    await t.service.advance(THURSDAY);
    expect(t.asked()).toEqual([LEADER, OWNER]);
  });

  it('asks nobody, and looks nothing up, when no one holds the Hub', async () => {
    const t = make({ hub: [] });
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([]);
    expect(t.askTotals).not.toHaveBeenCalled();
  });

  it('posts nothing when another server moved it first', async () => {
    const t = make();
    t.store.ask.mockResolvedValueOnce(false);
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([]);
  });

  it('takes the card back once it is reopened or set aside', async () => {
    const t = make();
    await t.service.advance(MONDAY);
    t.rows[0].live = false;
    await t.service.advance(NEXT_DAY);
    expect(t.asked()).toEqual([]);
    expect(t.rows).toEqual([]);
  });

  it('goes on with the others when one fails', async () => {
    const t = make();
    t.rows.push({ ...t.rows[0], id: 'k2' });
    t.store.ask.mockRejectedValueOnce(new Error('db'));
    await t.service.advance(MONDAY);
    expect(t.asked()).toEqual([LEADER]);
  });
});

describe('the answer', () => {
  it('is saved with its note, and takes back the other cards', async () => {
    const t = make({ check: { leaderUserId: null } });
    await t.service.advance(MONDAY);
    await t.answer(OWNER2, { optionKey: 'partly', text: ' Half of them. ' });
    expect(t.store.settle).toHaveBeenCalledWith(
      'k1',
      'partly',
      'Half of them.',
      OWNER2,
      expect.any(Date),
    );
    expect(t.asked()).toEqual([]);
  });

  it.each([
    ['only a note', { text: 'Hard to say' }, 'Choose one of the answers.'],
    [
      'a note that is too long',
      { optionKey: 'yes', text: 'x'.repeat(1001) },
      '1000 characters',
    ],
  ])('is asked again after %s, saying why', async (_n, a, why) => {
    const t = make();
    await t.service.advance(MONDAY);
    const card = await t.answer(LEADER, a);
    expect(card.resumeError).toContain(why);
    expect(t.store.settle).not.toHaveBeenCalled();
    expect(t.asked()).toEqual([LEADER]);
  });
});
