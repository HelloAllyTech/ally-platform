import { INDIA_CRISIS_LINES } from '../../engine/blocked-notice';
import {
  CRISIS_LINE_NUMBERS,
  CRISIS_NUMBERS,
} from '../crisis-numbers.registry';

/**
 * OX1 §6, the CI parity check: the numbers on the Safety screen are exactly the numbers Ally's
 * fixed crisis lines give, in every language. Read-only: it never changes a crisis line. If a
 * crisis line's number changes, update the registry (and its last-checked date) in the same PR.
 */
describe('crisis numbers registry parity', () => {
  const numbersIn = (text: string) =>
    (text.match(/\b\d{3,}\b/g) ?? []).filter((n) => !/^(?:24)$/.test(n));

  it.each(Object.entries(INDIA_CRISIS_LINES))(
    'gives every registry number in the %s crisis lines',
    (_language, line) => {
      for (const entry of CRISIS_LINE_NUMBERS) {
        expect(line).toMatch(new RegExp(`\\b${entry.number}\\b`));
      }
    },
  );

  it.each(Object.entries(INDIA_CRISIS_LINES))(
    'has a registry entry for every number in the %s crisis lines',
    (_language, line) => {
      const registered = new Set(
        CRISIS_LINE_NUMBERS.map((entry) => entry.number),
      );
      for (const number of numbersIn(line)) {
        expect(registered).toContain(number);
      }
    },
  );

  it('gives each number a source, a link and a real check date', () => {
    for (const entry of CRISIS_NUMBERS) {
      expect(entry.source.trim()).not.toBe('');
      expect(entry.sourceUrl).toMatch(/^https:\/\//);
      expect(entry.lastChecked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Date.parse(entry.lastChecked)).not.toBeNaN();
    }
  });
});
