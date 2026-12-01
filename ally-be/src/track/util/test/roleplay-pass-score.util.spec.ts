import { lastStatePassScore } from '../roleplay-pass-score.util';

describe('lastStatePassScore (IDEA-0968)', () => {
  it('is where the last (most open) state starts', () => {
    expect(
      lastStatePassScore([
        { name: 'Pulling away', scoreLower: -140, scoreUpper: 0 },
        { name: 'Guarded', scoreLower: 0, scoreUpper: 70 },
        { name: 'Open', scoreLower: 210, scoreUpper: 280 },
        { name: 'Cautious', scoreLower: 70, scoreUpper: 210 },
      ]),
    ).toBe(210);
  });

  it('is 0 (no pass score) without usable states', () => {
    expect(lastStatePassScore(undefined)).toBe(0);
    expect(lastStatePassScore([])).toBe(0);
    expect(lastStatePassScore([{ name: 'x', scoreLower: null }])).toBe(0);
    // Only a rupture state below 0: nothing to reach.
    expect(lastStatePassScore([{ scoreLower: -100, scoreUpper: 0 }])).toBe(0);
  });
});
