import { suggestionFingerprint } from '../plan-discovery.service';

describe('suggested ideas', () => {
  it('suppresses a suggestion whatever its word order or punctuation', () => {
    expect(suggestionFingerprint('Learners drop off, after missed week')).toBe(
      suggestionFingerprint('after a missed week learners drop off'),
    );
  });
});
