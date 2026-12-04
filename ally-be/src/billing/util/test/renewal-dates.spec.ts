import {
  firstRenewalFrom,
  nextRenewalAfter,
  renewalDayIn,
} from '../renewal-dates';

/** FX2 D3: monthly renewal on the same day each month, falling back to the month's last day. */
describe('monthly renewal dates (FX2 D3)', () => {
  it('uses the day itself when the month has it', () => {
    expect(renewalDayIn(2026, 11, 15)).toBe('2026-12-15');
  });

  it.each([
    [2027, 1, 31, '2027-02-28'], // February, not a leap year
    [2028, 1, 31, '2028-02-29'], // leap year
    [2027, 3, 31, '2027-04-30'], // April has 30
    [2027, 1, 29, '2027-02-28'],
  ])('%i-%i day %i falls back to %s', (y, m, d, expected) => {
    expect(renewalDayIn(y, m, d)).toBe(expected);
  });

  it('31st: Jan 31 → Feb 28 → Mar 31 (back to the day after a short month)', () => {
    expect(nextRenewalAfter(31, '2027-01-31')).toBe('2027-02-28');
    expect(nextRenewalAfter(31, '2027-02-28')).toBe('2027-03-31');
    expect(nextRenewalAfter(31, '2027-03-31')).toBe('2027-04-30');
  });

  it('crosses the year end', () => {
    expect(nextRenewalAfter(5, '2026-12-05')).toBe('2027-01-05');
    expect(nextRenewalAfter(31, '2026-12-31')).toBe('2027-01-31');
  });

  it('is strictly after: a run on the day moves to next month', () => {
    expect(nextRenewalAfter(3, '2026-12-03')).toBe('2027-01-03');
    expect(nextRenewalAfter(3, '2026-12-02')).toBe('2026-12-03');
  });

  it('a new renewal is first due today when today is its day, else the next one', () => {
    expect(firstRenewalFrom(3, '2026-12-03')).toBe('2026-12-03');
    expect(firstRenewalFrom(1, '2026-12-03')).toBe('2027-01-01');
    expect(firstRenewalFrom(31, '2027-02-10')).toBe('2027-02-28');
  });
});
