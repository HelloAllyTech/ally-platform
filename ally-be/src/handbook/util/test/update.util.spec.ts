import { HandbookChangeGrade } from '../../enum/handbook.enum';
import { inputHash } from '../outline.util';
import {
  assignByMargin,
  groupOrphans,
  guardGrade,
  parseGrade,
  planChapterWork,
  wordDiffShare,
} from '../update.util';
import { normalise } from '../vector.util';

const vec = (...xs: number[]) => normalise(Float32Array.from(xs));

describe('assignByMargin (§7.1)', () => {
  const targets = [
    { id: 'a', brief: vec(1, 0, 0), centroid: null },
    { id: 'b', brief: vec(0, 1, 0), centroid: vec(0, 1, 0.1) },
  ];

  it('assigns a clear strong match', () => {
    const r = assignByMargin([{ id: 'n1', vector: vec(1, 0.05, 0) }], targets);
    expect(r.added.get('a')).toEqual(['n1']);
    expect(r.orphans).toEqual([]);
  });

  it('a weak match waits in the orphan pool', () => {
    const r = assignByMargin([{ id: 'n1', vector: vec(0, 0, 1) }], targets);
    expect(r.added.size).toBe(0);
    expect(r.orphans).toEqual(['n1']);
    expect(r.ambiguous).toBe(0);
  });

  it('a strong match torn between two chapters (inside the margin) is an orphan, not a coin toss', () => {
    // Equally close to a and b, and both scores are above STRONG (0.707 each).
    const r = assignByMargin([{ id: 'n1', vector: vec(1, 1, 0) }], targets);
    expect(r.added.size).toBe(0);
    expect(r.orphans).toEqual(['n1']);
    expect(r.ambiguous).toBe(1);
  });

  it('the margin is a parameter: zero margin assigns the tie deterministically', () => {
    const r = assignByMargin(
      [{ id: 'n1', vector: vec(1, 1, 0) }],
      targets,
      0.55,
      0,
    );
    expect([...r.added.values()].flat()).toEqual(['n1']);
  });

  it('uses the better of brief and centroid', () => {
    const r = assignByMargin(
      [{ id: 'n1', vector: vec(0, 1, 0.1) }],
      [
        { id: 'a', brief: vec(1, 0, 0), centroid: vec(0, 1, 0.1) },
        { id: 'b', brief: vec(0, 0, 1), centroid: null },
      ],
    );
    expect(r.added.get('a')).toEqual(['n1']);
  });

  it('with a single chapter the margin is against nothing', () => {
    const r = assignByMargin(
      [{ id: 'n1', vector: vec(1, 0.1, 0) }],
      [targets[0]],
    );
    expect(r.added.get('a')).toEqual(['n1']);
  });
});

describe('planChapterWork (§7.3 revise, don’t rewrite)', () => {
  const ids = (n: number, p = 'k') =>
    Array.from({ length: n }, (_, i) => `${p}${String(i).padStart(2, '0')}`);
  const brief = 'Scope.\nNot covered here: x.';
  const prevOf = (noteIds: string[], b = brief, voice = 'balanced') => ({
    noteIds,
    inputHash: inputHash(noteIds, b, voice),
  });
  const base = {
    brief,
    voice: 'balanced',
    revisionsSinceWrite: 0,
    exists: () => true,
  };

  it('unchanged input hash → skip (zero tokens)', () => {
    const notes = ids(8);
    expect(
      planChapterWork({ ...base, noteIds: notes, previous: prevOf(notes) }),
    ).toEqual({ mode: 'skip' });
  });

  it('no previous version → a full write', () => {
    expect(
      planChapterWork({ ...base, noteIds: ids(8), previous: null }),
    ).toEqual({ mode: 'write', reason: 'new' });
  });

  it('two new key points → revise with ONLY those two', () => {
    const old = ids(8);
    const now = [...old, 'z1', 'z2'];
    const w = planChapterWork({ ...base, noteIds: now, previous: prevOf(old) });
    expect(w).toEqual({
      mode: 'revise',
      reason: 'delta',
      added: ['z1', 'z2'],
      removed: [],
    });
  });

  it('key points moved to another chapter (still existing) → revise with them as removed', () => {
    const old = ids(10);
    const now = old.slice(0, 8);
    const w = planChapterWork({ ...base, noteIds: now, previous: prevOf(old) });
    expect(w).toMatchObject({ mode: 'revise', removed: ['k08', 'k09'] });
  });

  it('key points deleted with their document → full rewrite (their text no longer exists)', () => {
    const old = ids(10);
    const now = old.slice(0, 8);
    const w = planChapterWork({
      ...base,
      noteIds: now,
      previous: prevOf(old),
      exists: (id) => !['k08', 'k09'].includes(id),
    });
    expect(w).toEqual({ mode: 'write', reason: 'removed_document' });
  });

  it('a changed brief or voice → full rewrite', () => {
    const old = ids(8);
    expect(
      planChapterWork({
        ...base,
        noteIds: [...old, 'z1'],
        previous: prevOf(old, 'Old scope.\nNot covered here: y.'),
      }),
    ).toEqual({ mode: 'write', reason: 'brief_or_voice' });
    expect(
      planChapterWork({
        ...base,
        voice: 'intermediate',
        noteIds: old,
        previous: prevOf(old),
      }),
    ).toEqual({ mode: 'write', reason: 'brief_or_voice' });
  });

  it('a change touching more than half the key points → full rewrite', () => {
    const old = ids(6);
    const w = planChapterWork({
      ...base,
      noteIds: [...old, ...ids(7, 'z')],
      previous: prevOf(old),
    });
    expect(w).toEqual({ mode: 'write', reason: 'large_change' });
  });

  it('compaction: after 5 revisions in a row the next change is a full rewrite', () => {
    const old = ids(8);
    const input = { ...base, noteIds: [...old, 'z1'], previous: prevOf(old) };
    expect(planChapterWork({ ...input, revisionsSinceWrite: 4 }).mode).toBe(
      'revise',
    );
    expect(planChapterWork({ ...input, revisionsSinceWrite: 5 })).toEqual({
      mode: 'write',
      reason: 'compaction',
    });
  });

  it('a gate hold forces a full rewrite even with an unchanged hash', () => {
    const notes = ids(8);
    expect(
      planChapterWork({
        ...base,
        noteIds: notes,
        previous: prevOf(notes),
        forceRewrite: true,
      }),
    ).toEqual({ mode: 'write', reason: 'gate' });
  });
});

describe('change-grading guards', () => {
  const words = (n: number, w = 'word') =>
    Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');
  const ch = (body: string) => ({
    title: 'T',
    inShort: 'In short.',
    bodyMd: body,
    takeaways: ['a', 'b', 'c'],
  });

  it('wordDiffShare: identical 0, disjoint 1, a few words changed ≈ their share', () => {
    expect(wordDiffShare('a b c', 'a b c')).toBe(0);
    expect(wordDiffShare('a b c', 'x y z')).toBe(1);
    const a = words(1000);
    const b = a.replace('word500 word501', 'changed one');
    expect(wordDiffShare(a, b)).toBeCloseTo(0.002, 3);
    expect(wordDiffShare('', '')).toBe(0);
  });

  it('identical text → small without asking a model', () => {
    expect(guardGrade(ch(words(900)), ch(words(900)))).toEqual({
      grade: HandbookChangeGrade.SMALL,
      whatChanged: null,
    });
  });

  it('under 5% of words changed → small', () => {
    const a = words(1000);
    const b = `${a} ${words(20, 'extra')}`;
    expect(guardGrade(ch(a), ch(b))?.grade).toBe('small');
  });

  it('a real change → null (ask the grader)', () => {
    const a = words(1000);
    const b = `${a} ${words(200, 'extra')}`;
    expect(guardGrade(ch(a), ch(b))).toBeNull();
  });

  it('parseGrade accepts only the three grades', () => {
    expect(parseGrade('major')).toBe('major');
    expect(parseGrade('new')).toBeNull();
    expect(parseGrade(3)).toBeNull();
  });
});

describe('groupOrphans (the orphan pool as topic groups)', () => {
  it('keeps one new topic together and leaves a too-small group waiting', () => {
    const notes = [
      ...['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((id, i) => ({
        id,
        vector: vec(1, 0.02 * i, 0),
      })),
      { id: 'b1', vector: vec(0, 1, 0) },
      { id: 'b2', vector: vec(0, 1, 0.05) },
    ];
    const groups = groupOrphans(notes);
    expect(groups.map((g) => g.noteIds)).toEqual([
      ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
    ]);
  });

  it('separates two topics and is repeatable', () => {
    const notes = ['x', 'y'].flatMap((t, ti) =>
      [0, 1, 2].map((i) => ({
        id: `${t}${i}`,
        vector: ti ? vec(0, 1, 0.01 * i) : vec(1, 0, 0.01 * i),
      })),
    );
    const a = groupOrphans(notes);
    expect(a.map((g) => g.noteIds)).toEqual([
      ['x0', 'x1', 'x2'],
      ['y0', 'y1', 'y2'],
    ]);
    expect(groupOrphans([...notes].reverse()).map((g) => g.noteIds)).toEqual(
      a.map((g) => g.noteIds),
    );
  });
});
