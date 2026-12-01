import { HandbookGateCode } from '../../enum/handbook.enum';
import {
  applyOrder,
  clampTitle,
  cleanTitle,
  ensureBrief,
  inputHash,
  levelFromNotes,
  OutlineNode,
  prerequisiteCycle,
  prerequisitesInOrder,
  readingOrder,
  slugify,
  startPath,
  uniqueSlugs,
  validateOutline,
} from '../outline.util';

const BRIEF = 'Covers the basics.\nNot covered here: neighbours.';

/** A synthetic, valid tree: `s` sections x `u` subsections x `c` chapters. */
function tree(
  s: number,
  u: number,
  c: number,
  opts: { level?: string } = {},
): OutlineNode[] {
  const out: OutlineNode[] = [];
  for (let i = 0; i < s; i++) {
    const sid = `s${i}`;
    out.push({
      id: sid,
      parentId: null,
      type: 'section',
      title: `Section ${i}`,
      slug: `s-${i}`,
      brief: 'x',
      level: 'mixed',
      position: i,
      prerequisiteIds: [],
    });
    for (let j = 0; j < u; j++) {
      const uid = `${sid}u${j}`;
      out.push({
        id: uid,
        parentId: sid,
        type: 'subsection',
        title: `Part ${j}`,
        slug: `p-${j}`,
        brief: '',
        level: 'mixed',
        position: j,
        prerequisiteIds: [],
      });
      for (let k = 0; k < c; k++) {
        out.push({
          id: `${uid}c${k}`,
          parentId: uid,
          type: 'chapter',
          title: `Chapter ${k}`,
          slug: `c-${k}`,
          brief: BRIEF,
          level: opts.level ?? 'beginner',
          position: k,
          prerequisiteIds: [],
          noteCount: 5,
        });
      }
    }
  }
  return out;
}

describe('handbook outline rules', () => {
  it('cleans and clamps titles to seven words', () => {
    expect(cleanTitle('  "How AI models learn."  ')).toBe(
      'How AI models learn',
    );
    expect(cleanTitle(42)).toBeNull();
    expect(
      clampTitle(
        'How large language models learn patterns from the examples they see',
      ),
    ).toBe('How large language models learn patterns');
    expect(clampTitle('One two three four five six and seven')).toBe(
      'One two three four five six',
    );
  });

  it('always ends a brief with "Not covered here"', () => {
    expect(ensureBrief('Scope.', ['A', 'B'])).toMatch(
      /Scope\.\nNot covered here: A; B/,
    );
    expect(ensureBrief('Scope.\nNot covered here: x.', [])).toBe(
      'Scope.\nNot covered here: x.',
    );
    expect(ensureBrief(undefined, [])).toMatch(/^Not covered here/);
  });

  it('makes plain, unique slugs', () => {
    expect(slugify('What makes a good prompt?')).toBe(
      'what-makes-a-good-prompt',
    );
    expect(slugify('Café & naïve')).toBe('cafe-naive');
    expect(slugify('???')).toBe('chapter');
    expect(uniqueSlugs(['A b', 'a B', 'C'])).toEqual(['a-b', 'a-b-2', 'c']);
  });

  it('applies a proposed order only as a permutation', () => {
    expect(applyOrder(['a', 'b', 'c'], ['c', 'x', 'c', 'a'])).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(applyOrder(['a', 'b'], 'nonsense')).toEqual(['a', 'b']);
  });

  it('keeps only backward prerequisites, so no cycle can be made', () => {
    const out = prerequisitesInOrder(['a', 'b', 'c'], {
      a: ['c'],
      b: ['a', 'a', 'zz'],
      c: ['b', 'a'],
    });
    expect(out).toEqual({ a: [], b: ['a'], c: ['b', 'a'] });
  });

  it('levels from key points', () => {
    expect(
      levelFromNotes(['beginner', 'beginner', 'beginner', 'intermediate']),
    ).toBe('beginner');
    expect(
      levelFromNotes([
        'intermediate',
        'intermediate',
        'beginner',
        'intermediate',
      ]),
    ).toBe('intermediate');
    expect(levelFromNotes(['beginner', 'intermediate'])).toBe('mixed');
  });

  describe('validateOutline (IA limits as a gate)', () => {
    it('accepts a valid 4x4x4 tree and a small one-subsection book', () => {
      expect(validateOutline(tree(4, 4, 4))).toEqual([]);
      expect(validateOutline(tree(1, 1, 6))).toEqual([]);
      expect(validateOutline(tree(1, 1, 3))).toEqual([]); // only 3 chapters exist at all
    });

    it('flags more than nine children', () => {
      const issues = validateOutline(tree(1, 1, 10));
      expect(issues.map((i) => i.code)).toContain(HandbookGateCode.IA_LIMITS);
    });

    it('flags a thin subsection when the book has material for four', () => {
      const t = tree(1, 2, 4);
      const victim = t.filter((n) => n.parentId === 's0u1');
      victim.slice(1).forEach((n) => (n.parentId = 's0u0')); // 7 and 1
      const issues = validateOutline(t);
      expect(
        issues.some(
          (i) => i.code === HandbookGateCode.IA_LIMITS && i.nodeId === 's0u1',
        ),
      ).toBe(true);
    });

    it('flags fewer than four sections once there are 16 subsections', () => {
      expect(validateOutline(tree(2, 8, 4)).map((i) => i.code)).toContain(
        HandbookGateCode.IA_LIMITS,
      );
    });

    it('flags a fourth level, a long title, a missing brief and duplicate slugs', () => {
      const t = tree(1, 1, 5);
      t.find((n) => n.id === 's0u0c0')!.title =
        'One two three four five six seven eight';
      t.find((n) => n.id === 's0u0c1')!.brief = 'No exclusions line';
      t.find((n) => n.id === 's0u0c2')!.slug = 'c-3';
      t.push({
        ...t.find((n) => n.id === 's0u0c4')!,
        id: 'deep',
        parentId: 's0u0c4',
      });
      const ids = validateOutline(t)
        .filter((i) => i.code === HandbookGateCode.IA_LIMITS)
        .map((i) => i.nodeId);
      expect(ids).toEqual(
        expect.arrayContaining(['s0u0c0', 's0u0c1', 's0u0', 's0u0c4']),
      );
    });

    it('flags a prerequisite cycle and thin chapters', () => {
      const t = tree(1, 1, 4);
      t.find((n) => n.id === 's0u0c0')!.prerequisiteIds = ['s0u0c1'];
      t.find((n) => n.id === 's0u0c1')!.prerequisiteIds = ['s0u0c0'];
      t.find((n) => n.id === 's0u0c3')!.noteCount = 2;
      const issues = validateOutline(t);
      expect(prerequisiteCycle(t).sort()).toEqual(['s0u0c0', 's0u0c1']);
      expect(
        issues.filter((i) => i.code === HandbookGateCode.CYCLE),
      ).toHaveLength(2);
      expect(
        issues.find((i) => i.code === HandbookGateCode.TOO_FEW_KEY_POINTS)
          ?.nodeId,
      ).toBe('s0u0c3');
    });
  });

  it('reads chapters in section → subsection → chapter order', () => {
    const t = tree(2, 1, 4);
    t.find((n) => n.id === 's0')!.position = 1;
    t.find((n) => n.id === 's1')!.position = 0;
    expect(readingOrder(t)[0].id).toBe('s1u0c0');
  });

  it('builds a Start here path across sections, in reading order, after prerequisites', () => {
    const t = tree(4, 1, 4);
    t.find((n) => n.id === 's0u0c0')!.prerequisiteIds = ['s0u0c1']; // forward-pointing: must wait
    const path = startPath(t);
    expect(path).toHaveLength(8);
    const order = readingOrder(t).map((c) => c.id);
    expect(
      [...path].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    ).toEqual(path);
    expect(new Set(path.map((id) => id.slice(0, 2))).size).toBe(4); // breadth
    expect(startPath(t, new Set(['s1u0c0']))).not.toContain('s1u0c0');
    // intermediate-only book still gets a path from mixed? none here → empty
    expect(startPath(tree(1, 1, 4, { level: 'intermediate' }))).toEqual([]);
  });

  it('input hash ignores note order and changes with brief, voice or style', () => {
    const h = inputHash(['b', 'a'], 'brief', 'balanced');
    expect(h).toHaveLength(64);
    expect(inputHash(['a', 'b'], 'brief', 'balanced')).toBe(h);
    expect(inputHash(['a', 'b', 'c'], 'brief', 'balanced')).not.toBe(h);
    expect(inputHash(['a', 'b'], 'brief!', 'balanced')).not.toBe(h);
    expect(inputHash(['a', 'b'], 'brief', 'intermediate')).not.toBe(h);
    expect(inputHash(['a', 'b'], 'brief', 'balanced', 'w2')).not.toBe(h);
  });
});
