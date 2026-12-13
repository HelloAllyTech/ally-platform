import {
  ROLEPLAY_LAB_CODE_PATTERN,
  parseRunRef,
  runRef,
} from '../roleplay-lab.constants';

describe('Roleplay Lab references', () => {
  it('names a run after its roleplay code', () => {
    expect(runRef('LAB-001', 12)).toBe('LAB-001-R12');
    expect(runRef(null, 12)).toBe('R12');
  });

  it.each([
    ['LAB-001-R12', { code: 'LAB-001', runNumber: 12 }],
    ['lab-001-r12', { code: 'LAB-001', runNumber: 12 }],
    ['  R12 ', { code: null, runNumber: 12 }],
    ['12', { code: null, runNumber: 12 }],
  ])('reads %p', (input, expected) => {
    expect(parseRunRef(input)).toEqual(expected);
  });

  it.each(['', 'LAB-001', 'R0', 'LAB-1-R2', 'R12; drop table', 'R1234567890'])(
    'rejects %p',
    (input) => {
      expect(parseRunRef(input)).toBeNull();
    },
  );

  it('matches the worker manifest pattern', () => {
    expect(ROLEPLAY_LAB_CODE_PATTERN.test('LAB-001')).toBe(true);
    expect(ROLEPLAY_LAB_CODE_PATTERN.test('LAB-01')).toBe(false);
    expect(ROLEPLAY_LAB_CODE_PATTERN.test('lab-001')).toBe(false);
  });
});
