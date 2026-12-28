import {
  CRISIS_SUITE_VERSION,
  languageRows,
  safetyTextsApproved,
} from '../go-live-gate';

/**
 * FX21 TA-3 (approved by Shehbaz 23 Dec): a language whose fixed safety texts aren't approved is
 * off for customers even when its crisis check passed, so a Marathi writer never gets English at a
 * safety moment from a bot that "speaks Marathi". The others still go live.
 */
describe('a language without approved safety texts (FX21 TA-3)', () => {
  const passed = {
    status: 'pass',
    suiteVersion: CRISIS_SUITE_VERSION,
    checkedAt: '2026-12-23T00:00:00Z',
    passed: 8,
    total: 8,
  } as never;

  it('knows which languages have approved texts', () => {
    expect(safetyTextsApproved('en')).toBe(true);
    expect(safetyTextsApproved('en-IN')).toBe(true);
    expect(safetyTextsApproved('hi')).toBe(true);
    expect(safetyTextsApproved('hi-Latn')).toBe(true);
    expect(safetyTextsApproved('mr')).toBe(false);
    expect(safetyTextsApproved('kn')).toBe(false);
  });

  it('a passed Marathi row is no_texts, and English stays live', () => {
    const rows = languageRows(['en', 'mr'], { en: passed, mr: passed });
    expect(rows.map((r) => [r.language, r.status])).toEqual([
      ['en', 'pass'],
      ['mr', 'no_texts'],
    ]);
  });

  it('an unchecked or failed Marathi row keeps its own status', () => {
    const rows = languageRows(['mr'], {});
    expect(rows[0].status).toBe('unchecked');
  });
});
