import { asMeasured } from '../generator/connectors/quality-judges.connector';
import { askReport, betResult, pastBet } from '../outcomes/bet-result.rules';
import { spread } from '../ranking/ranking.rules';
import {
  applyEdit,
  betSentence,
  type OnePage,
  parseOnePage,
} from '../shelf/one-page.rules';
import { changeBet } from '../shelf/page-changes.rules';
import { directPage, inDays, METRIC, rawPage, RESULT } from './shelf.fixtures';

const direct = (over = {}) =>
  parseOnePage(directPage(over), [METRIC], new Date(), true) as OnePage;
const uncounted = {
  from: null,
  to: null,
  sourceRef: '',
  collect: 'Count for two weeks.',
};

/** 12-30: a PRD promises the number its own work moves, and only names the company metric. */
describe('A bet on the number its own work moves', () => {
  it('keeps that number, and none for the company metric', () => {
    const p = parseOnePage(
      rawPage({ bet: { to: 55, result: RESULT } }),
      [METRIC],
      new Date(),
      true,
    ) as OnePage;
    expect(p.bet).toMatchObject({ from: 40, to: null, result: RESULT });
    expect(betSentence(p)).toMatch(
      /people who stop at step three should go from 30% to 15% by .*It should help “People who finish setup”\.$/,
    );
  });

  it('a run asked for one never shows a page without it; an older page still reads', () => {
    expect(parseOnePage(rawPage(), [METRIC], new Date(), true)).toMatch(
      /no number that the work itself moves/,
    );
    expect(parseOnePage(rawPage(), [METRIC])).toMatchObject({
      bet: { to: 55 },
    });
  });

  it.each([
    [{ what: '' }, /does not say what number/],
    [{ better: 'sideways' }, /which way/],
    [{ to: 45 }, /should go down from 30/],
    [{ to: null }, /should get to/],
    [{ to: -1 }, /between 0 and 100/],
    [{ ...uncounted, collect: '' }, /how we will/],
  ])('refuses %j', (over, said) => {
    expect(direct(over)).toMatch(said);
  });

  it('nobody has counted it yet: says how we will', () => {
    const p = direct(uncounted);
    expect(betSentence(p)).toMatch(
      /should go down by .*Nobody has counted it yet: Count for two weeks\./,
    );
  });

  it('an edit and a change to the bet move its own number', () => {
    const edited = applyEdit(
      { title: 'A shorter setup', onePage: direct(), miniPrd: null },
      { bet: { to: 10 } },
    ) as { onePage: OnePage };
    expect(edited.onePage.bet).toMatchObject({
      to: null,
      result: { from: 30, to: 10 },
    });
    const changed = changeBet(direct(), { to: 20, why: 'Slower' } as never, [
      METRIC,
    ]) as { page: OnePage; changed: string[] };
    expect(changed.changed).toEqual(['goal']);
    expect(changed.page.bet.result).toMatchObject({ from: 30, to: 20 });
  });

  it.each(['ab_test', 'before_after'] as const)(
    'is judged on what its builder counted, not on the company metric: %s',
    (kind) => {
      const page = { ...direct() };
      page.check = { ...page.check, kind };
      const read = (answer: any, now = inDays(100)) =>
        betResult(
          { page, releasedAt: new Date(), answer },
          [{ measuredOn: inDays(95), value: 90 }],
          new Date(now),
        );
      expect(read(null, inDays(1)).state).toBe('running');
      const due = read(null);
      expect(due).toMatchObject({ state: 'waiting_value', verdict: null });
      expect(askReport(due, page, new Date(inDays(100)))).toBe(true);
      expect(read('yes')).toMatchObject({ verdict: 'worked', after: null });
      expect(read('no').verdict).toBe('no');
      expect(read('too_early').verdict).toBe('cant_tell');
      expect(
        pastBet({ title: 'T', page, note: '' } as never, read('yes')).promised,
      ).toMatch(/^people who stop at step three: From 30% to 15%/);
    },
  );
});

describe('What is written next', () => {
  const x = (id: string, score: number, lane: string | null) => ({
    id,
    score,
    lane,
  });
  const from = [x('a', 90, 'A'), x('b', 88, 'A'), x('c', 82, 'B')];
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it('spreads close ones over the strategy, and still lets a much stronger one through', () => {
    expect(ids(spread(from, [], 2))).toEqual(['a', 'c']);
    expect(ids(spread(from, ['A'], 1))).toEqual(['c']);
    expect(ids(spread([x('a', 90, 'A'), x('d', 40, 'B')], ['A'], 1))).toEqual([
      'a',
    ]);
    expect(ids(spread(from, [], 9))).toHaveLength(3);
  });
});

it('a figure kept from before says whose speech was misheard', () => {
  const said = asMeasured(
    '31% of judged roleplay turns were garbled or in the wrong language in Hindi',
  );
  expect(said).toContain("the learner's own speech written down wrongly");
  expect(said).not.toContain('garbled');
  expect(asMeasured(null)).toBeNull();
});
