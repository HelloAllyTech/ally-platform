import {
  balancedClusters,
  buildSkeleton,
  chapterCount,
  groupCount,
  planShape,
  rootGroupCount,
} from '../cluster.util';
import { syntheticVectors } from './fixtures';

describe('handbook clustering', () => {
  it('groupCount always allows 4–9 per group once there are 4 items', () => {
    for (let n = 4; n <= 400; n++) {
      const k = groupCount(n);
      expect(n / k).toBeGreaterThanOrEqual(4);
      expect(n / k).toBeLessThanOrEqual(9);
    }
    expect(groupCount(3)).toBe(1);
    expect(groupCount(0)).toBe(0);
  });

  it('rootGroupCount gives at least 4 sections once 16 subsections exist', () => {
    for (let u = 16; u <= 81; u++) {
      const s = rootGroupCount(u);
      expect(s).toBeGreaterThanOrEqual(4);
      expect(s).toBeLessThanOrEqual(9);
      expect(u / s).toBeGreaterThanOrEqual(4);
    }
  });

  it('subsections never exceed 81 even for the largest book', () => {
    expect(planShape(1_000_000)).toEqual({
      chapters: 729,
      subsections: 81,
      sections: 9,
    });
    for (let c = 4; c <= 729; c += 5) {
      const u = planShape(c * 10).subsections;
      expect(u).toBeLessThanOrEqual(81);
    }
  });

  it('chapterCount respects the minimum key points and the 9x9x9 ceiling', () => {
    expect(chapterCount(0)).toBe(0);
    expect(chapterCount(5)).toBe(1);
    expect(chapterCount(30)).toBe(4); // a single 30-point document still makes a real subsection
    expect(chapterCount(100)).toBe(10);
    expect(chapterCount(1_000_000)).toBe(729);
    for (let n = 1; n < 2000; n += 37) {
      const c = chapterCount(n);
      if (n >= 3) expect(n / c).toBeGreaterThanOrEqual(3);
    }
  });

  it('balancedClusters honours the size bounds and is deterministic', () => {
    const v = syntheticVectors(120, 7);
    const a = balancedClusters(v, 16, 4, 9);
    const b = balancedClusters(v, 16, 4, 9);
    expect(a).toEqual(b);
    expect(a).toHaveLength(16);
    for (const g of a) {
      expect(g.length).toBeGreaterThanOrEqual(4);
      expect(g.length).toBeLessThanOrEqual(9);
    }
    expect(a.flat().sort((x, y) => x - y)).toEqual(v.map((_, i) => i));
  });

  it('balancedClusters refuses impossible bounds', () => {
    expect(() => balancedClusters(syntheticVectors(10, 2), 3, 4, 9)).toThrow();
  });

  const check = (notes: number, topics: number) => {
    const sk = buildSkeleton(syntheticVectors(notes, topics));
    const shape = planShape(notes);
    const chapters = sk.flatMap((s) =>
      s.subsections.flatMap((u) => u.chapters),
    );
    const subs = sk.flatMap((s) => s.subsections);
    expect(chapters).toHaveLength(shape.chapters);
    expect(subs).toHaveLength(shape.subsections);
    expect(sk).toHaveLength(shape.sections);
    // every note exactly once
    expect(chapters.flatMap((c) => c.notes).sort((a, b) => a - b)).toEqual(
      Array.from({ length: notes }, (_, i) => i),
    );
    for (const c of chapters)
      expect(c.notes.length).toBeGreaterThanOrEqual(Math.min(3, notes));
    for (const u of subs) {
      expect(u.chapters.length).toBeLessThanOrEqual(9);
      if (chapters.length >= 4)
        expect(u.chapters.length).toBeGreaterThanOrEqual(4);
    }
    for (const s of sk) {
      expect(s.subsections.length).toBeLessThanOrEqual(9);
      if (subs.length >= 4)
        expect(s.subsections.length).toBeGreaterThanOrEqual(4);
    }
    expect(sk.length).toBeLessThanOrEqual(9);
    if (subs.length >= 16) expect(sk.length).toBeGreaterThanOrEqual(4);
    return sk;
  };

  it('a tiny corpus (1 document, 30 key points) is one section, one subsection, 4 chapters', () => {
    const sk = check(30, 3);
    expect(sk).toHaveLength(1);
    expect(sk[0].subsections).toHaveLength(1);
    expect(sk[0].subsections[0].chapters).toHaveLength(4);
  });

  it.each([
    [2, 1],
    [7, 2],
    [150, 9],
    [600, 25],
    [2_400, 60],
  ])('obeys the IA limits for %i key points', (n, t) => {
    check(n, t);
  });

  it('is deterministic end to end', () => {
    const v = syntheticVectors(400, 12);
    const strip = (sk: ReturnType<typeof buildSkeleton>) =>
      sk.map((s) => s.subsections.map((u) => u.chapters.map((c) => c.notes)));
    expect(strip(buildSkeleton(v))).toEqual(strip(buildSkeleton(v)));
  });
});
