import { IntegrityFlag } from '../../enum/integrity-review.enum';
import {
  decideFlag,
  needsSecondRead,
  parseRead,
} from '../integrity-review.util';

describe('integrity review flags', () => {
  it.each([
    ['flagged', 'own', null, IntegrityFlag.AI_CONFIRMED],
    ['clear', 'helped', 'ai', IntegrityFlag.AI_LIKELY],
    ['clear', 'helped', 'person', IntegrityFlag.OUTSIDE_HELP],
    ['clear', 'helped', 'own', IntegrityFlag.WORTH_LISTENING],
    ['clear', 'unsure', 'ai', IntegrityFlag.WORTH_LISTENING],
    ['watch', 'own', 'own', IntegrityFlag.WORTH_LISTENING],
    ['clear', 'unsure', 'unsure', IntegrityFlag.NO_SIGNS],
    ['clear', 'own', null, IntegrityFlag.NO_SIGNS],
  ] as const)('%s / %s / %s → %s', (rules, screen, verify, flag) => {
    expect(decideFlag(rules, screen, verify)).toBe(flag);
  });

  it('pays for a second read only on a doubt the rules have not settled', () => {
    expect(needsSecondRead('clear', 'own')).toBe(false);
    expect(needsSecondRead('clear', 'unsure')).toBe(true);
    expect(needsSecondRead('watch', 'own')).toBe(true);
    expect(needsSecondRead('flagged', 'helped')).toBe(false);
  });

  it('reads the JSON answer and refuses anything else', () => {
    expect(
      parseRead('{"verdict":"ai","lines":[2,"3"],"reason":"x"}', ['ai']),
    ).toEqual({ verdict: 'ai', lines: [2, 3], reason: 'x' });
    expect(() => parseRead('{"verdict":"maybe"}', ['ai'])).toThrow();
    expect(() => parseRead('no json here', ['ai'])).toThrow();
  });
});
