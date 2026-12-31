import { fitPreferences, PairOutcome } from '../roadmap-preference.util';

const pick = (winner: string, loser: string, ageDays = 0): PairOutcome => ({
  winner,
  loser,
  ageDays,
});
const times = (n: number, outcome: PairOutcome): PairOutcome[] =>
  Array.from({ length: n }, () => outcome);

describe('fitPreferences', () => {
  it('scores nothing when there are no picks', () => {
    expect(fitPreferences([]).size).toBe(0);
  });

  it('puts the idea that keeps winning above 50 and the one that keeps losing below', () => {
    const fits = fitPreferences(times(8, pick('a', 'b')));
    expect(fits.get('a')!.score).toBeGreaterThan(50);
    expect(fits.get('b')!.score).toBeLessThan(50);
    expect(fits.get('a')).toMatchObject({ comparisons: 8, wins: 8 });
    expect(fits.get('b')).toMatchObject({ comparisons: 8, wins: 0 });
  });

  it('does not crown an idea on a single tap', () => {
    const fits = fitPreferences([pick('a', 'b')]);
    expect(fits.get('a')!.score).toBeGreaterThan(50);
    expect(fits.get('a')!.score).toBeLessThan(70);
  });

  it('moves further with more evidence', () => {
    const one = fitPreferences([pick('a', 'b')]).get('a')!.score;
    const ten = fitPreferences(times(10, pick('a', 'b'))).get('a')!.score;
    expect(ten).toBeGreaterThan(one);
  });

  it('carries preference through ideas that never met (a > b > c ranks a over c)', () => {
    const fits = fitPreferences([
      ...times(5, pick('a', 'b')),
      ...times(5, pick('b', 'c')),
    ]);
    const score = (id: string) => fits.get(id)!.score;
    expect(score('a')).toBeGreaterThan(score('b'));
    expect(score('b')).toBeGreaterThan(score('c'));
  });

  it('gives an even split 50 each', () => {
    const fits = fitPreferences([
      ...times(4, pick('a', 'b')),
      ...times(4, pick('b', 'a')),
    ]);
    expect(fits.get('a')!.score).toBeCloseTo(50, 1);
    expect(fits.get('b')!.score).toBeCloseTo(50, 1);
  });

  it('counts old picks for less than recent ones', () => {
    // Old picks say a > b; recent ones say b > a, the same number of times.
    const fits = fitPreferences([
      ...times(5, pick('a', 'b', 365)),
      ...times(5, pick('b', 'a', 1)),
    ]);
    expect(fits.get('b')!.score).toBeGreaterThan(fits.get('a')!.score);
  });

  it('values beating a strong idea above beating a weak one', () => {
    // s is strong (beats w often). x beat s once; y beat w once.
    const fits = fitPreferences([
      ...times(6, pick('s', 'w')),
      pick('x', 's'),
      pick('y', 'w'),
    ]);
    expect(fits.get('x')!.score).toBeGreaterThan(fits.get('y')!.score);
  });

  it('stays inside 0–100 and ignores malformed rows', () => {
    const fits = fitPreferences([
      ...times(200, pick('a', 'b')),
      pick('c', 'c'),
      { winner: '', loser: 'b', ageDays: 0 },
    ]);
    for (const fit of fits.values()) {
      expect(fit.score).toBeGreaterThanOrEqual(0);
      expect(fit.score).toBeLessThanOrEqual(100);
    }
    expect(fits.has('c')).toBe(false);
  });
});
