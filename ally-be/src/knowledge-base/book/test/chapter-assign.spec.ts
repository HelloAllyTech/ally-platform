import {
  assignPassages,
  MIN_CHAPTER_PASSAGES,
  unplacedShare,
} from '../chapter-assign';

/**
 * Code, not the model, places every passage (P0: the model left 64 of 218 out and doubled 8).
 */
describe('assignPassages', () => {
  const passages = (n: number) =>
    Array.from({ length: n }, (_, i) => `passage ${i}`);

  it('places every passage, even ones the model left out', () => {
    const result = assignPassages(passages(9), [
      { title: 'Hours', description: '', passages: [0, 1, 2] },
      { title: 'Fees', description: '', passages: [6, 7] },
    ]);
    expect(result.chapterOf).toHaveLength(9);
    expect(result.chapterOf.every((c) => c >= 0)).toBe(true);
    expect(result.unplacedByModel).toBe(4);
    // Left-out passages follow the passage before them (documents read in order).
    expect(result.chapterOf.slice(3, 6)).toEqual([0, 0, 0]);
  });

  it('a duplicated passage keeps its first chapter', () => {
    const result = assignPassages(passages(6), [
      { title: 'A', description: '', passages: [0, 1, 2] },
      { title: 'B', description: '', passages: [2, 3, 4, 5] },
    ]);
    expect(result.duplicatedByModel).toBe(1);
    expect(result.chapterOf[2]).toBe(0);
  });

  it('merges a too-small new chapter into its neighbour', () => {
    const result = assignPassages(passages(10), [
      { title: 'A', description: '', passages: [0, 1, 2, 3, 4] },
      { title: 'Tiny', description: '', passages: [5] },
      { title: 'C', description: '', passages: [6, 7, 8, 9] },
    ]);
    expect(result.chapters.map((c) => c.title)).not.toContain('Tiny');
    for (const c of result.chapters) {
      expect(c.passages.length).toBeGreaterThanOrEqual(MIN_CHAPTER_PASSAGES);
    }
  });

  it('caps a heading-per-passage PDF at one chapter per three passages', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      title: `Heading ${i}`,
      description: '',
      passages: [i],
    }));
    const result = assignPassages(passages(9), many);
    expect(result.chapters.length).toBeLessThanOrEqual(3);
  });

  it('never merges away a chapter the book already has', () => {
    const result = assignPassages(passages(6), [
      { title: 'New', description: '', passages: [0, 1, 2, 3, 4] },
      { title: 'Existing', existingId: 'ch-1', description: '', passages: [5] },
    ]);
    expect(result.chapters.map((c) => c.existingId)).toContain('ch-1');
  });

  it('a very short document is one chapter', () => {
    const result = assignPassages(passages(2), [
      { title: 'A', description: '', passages: [0] },
      { title: 'B', description: '', passages: [1] },
    ]);
    expect(result.chapters).toHaveLength(1);
  });

  it('refuses an answer with no chapters', () => {
    expect(() => assignPassages(passages(3), [])).toThrow();
  });

  it('measures the unplaced share for the retry rule', () => {
    expect(
      unplacedShare(10, [
        { title: 'A', description: '', passages: [0, 1, 2, 99] },
      ]),
    ).toBeCloseTo(0.7);
  });
});
