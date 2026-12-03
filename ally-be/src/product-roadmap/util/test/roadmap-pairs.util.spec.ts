import {
  choosePairs,
  PairCandidate,
  pairKey,
  seededRandom,
} from '../roadmap-pairs.util';

const ideas = (n: number, overrides: Partial<PairCandidate> = {}) =>
  Array.from({ length: n }, (_, i) => ({
    id: `i${i}`,
    comparisons: 0,
    score: 50,
    ...overrides,
  }));

describe('choosePairs', () => {
  it('needs at least two ideas', () => {
    expect(
      choosePairs({
        candidates: ideas(1),
        count: 3,
        seenPairs: new Set(),
        random: seededRandom(1),
      }),
    ).toEqual([]);
  });

  it('gives three pairs of six different ideas when the pool is big enough', () => {
    const pairs = choosePairs({
      candidates: ideas(10),
      count: 3,
      seenPairs: new Set(),
      random: seededRandom(7),
    });
    expect(pairs).toHaveLength(3);
    expect(new Set(pairs.flat()).size).toBe(6);
  });

  it('reuses ideas in a small pool but never repeats a pair in one email', () => {
    const pairs = choosePairs({
      candidates: ideas(3),
      count: 3,
      seenPairs: new Set(),
      random: seededRandom(3),
    });
    expect(pairs).toHaveLength(3);
    expect(new Set(pairs.map(([a, b]) => pairKey(a, b))).size).toBe(3);
  });

  it('sends fewer pairs than asked when only that many exist', () => {
    const pairs = choosePairs({
      candidates: ideas(2),
      count: 3,
      seenPairs: new Set(),
      random: seededRandom(3),
    });
    expect(pairs).toHaveLength(1);
  });

  it('skips pairs this person has already seen while unseen ones remain', () => {
    const candidates = ideas(4);
    // Every pair with i0 has been seen; i0 can still appear only if nothing else is left.
    const seenPairs = new Set(
      ['i1', 'i2', 'i3'].map((id) => pairKey('i0', id)),
    );
    for (let seed = 1; seed <= 20; seed++) {
      const [pair] = choosePairs({
        candidates,
        count: 1,
        seenPairs,
        random: seededRandom(seed),
      });
      expect(seenPairs.has(pairKey(pair[0], pair[1]))).toBe(false);
    }
  });

  it('lets seen pairs back once every pair has been seen', () => {
    const pairs = choosePairs({
      candidates: ideas(2),
      count: 1,
      seenPairs: new Set([pairKey('i0', 'i1')]),
      random: seededRandom(5),
    });
    expect(pairs).toHaveLength(1);
  });

  it('shows new ideas more often than well-compared ones', () => {
    const candidates: PairCandidate[] = [
      { id: 'new', comparisons: 0, score: 50 },
      ...ideas(9, { comparisons: 30 }),
    ];
    const random = seededRandom(11);
    let shown = 0;
    const runs = 400;
    for (let i = 0; i < runs; i++) {
      const [pair] = choosePairs({
        candidates,
        count: 1,
        seenPairs: new Set(),
        random,
      });
      if (pair.includes('new')) shown += 1;
    }
    // Uniform would show it in 20% of pairs (2 slots of 10 ideas).
    expect(shown / runs).toBeGreaterThan(0.5);
  });

  it('prefers close matchups', () => {
    const candidates: PairCandidate[] = [
      { id: 'a', comparisons: 10, score: 60 },
      { id: 'near', comparisons: 10, score: 58 },
      { id: 'far', comparisons: 10, score: 5 },
    ];
    const random = seededRandom(13);
    let near = 0;
    let far = 0;
    for (let i = 0; i < 600; i++) {
      const [pair] = choosePairs({
        candidates,
        count: 1,
        seenPairs: new Set(),
        random,
      });
      const key = pairKey(pair[0], pair[1]);
      if (key === pairKey('a', 'near')) near += 1;
      if (key === pairKey('a', 'far')) far += 1;
    }
    expect(near).toBeGreaterThan(far * 3);
  });

  it('puts the first-drawn idea on either side', () => {
    const sides = new Set<string>();
    const random = seededRandom(17);
    for (let i = 0; i < 50; i++) {
      const [pair] = choosePairs({
        candidates: ideas(2),
        count: 1,
        seenPairs: new Set(),
        random,
      });
      sides.add(pair[0]);
    }
    expect(sides).toEqual(new Set(['i0', 'i1']));
  });
});
