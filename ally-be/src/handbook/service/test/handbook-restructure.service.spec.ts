import { buildRestructureUserPrompt } from '../../constants/handbook-generation.prompt';
import { RestructureContext, SimNode } from '../../util/restructure.util';
import { normalise } from '../../util/vector.util';
import {
  parseOps,
  partitionInTwo,
  RestructureSituation,
  restructureInput,
  situationFingerprint,
} from '../handbook-restructure.service';
import { EngineNote } from '../handbook-tree.service';
import { workReason } from '../handbook-run.service';

const SECRET = 'SENTINEL-KEYPOINT-TEXT';

function situation(): RestructureSituation {
  const v = (i: number) =>
    normalise(Float32Array.from([1, i % 3, (i * 7) % 5, 0.5]));
  const notes: EngineNote[] = Array.from({ length: 20 }, (_, i) => ({
    id: `n${String(i).padStart(2, '0')}`,
    kind: 'claim',
    level: i % 2 ? 'beginner' : 'intermediate',
    text: `${SECRET} ${i} paraphrased content`,
    topicHint: i < 4 ? 'evaluation' : 'training',
    vector: v(i),
  }));
  const node = (
    id: string,
    parentId: string | null,
    type: SimNode['type'],
    noteIds: string[] = [],
  ): SimNode => ({
    id,
    parentId,
    type,
    title: `Title ${id}`,
    slug: id,
    brief: `Brief of ${id}. `.repeat(40),
    level: 'beginner',
    position: 0,
    prerequisiteIds: [],
    noteIds,
    hidden: false,
    status: 'active',
    mergedIntoId: null,
  });
  const base = [
    node('sec', null, 'section'),
    node('sub', 'sec', 'subsection'),
    node('ch1', 'sub', 'chapter', ['n04', 'n05', 'n06', 'n07', 'n08']),
    node('ch2', 'sub', 'chapter', ['n09']),
  ];
  return {
    base,
    groups: [
      {
        id: 'n00',
        noteIds: ['n00', 'n01', 'n02', 'n03'],
        centroid: notes[0].vector,
      },
    ],
    thin: ['ch2'],
    oversized: [],
    ctx: {} as RestructureContext,
    similarity: () => 0,
    noteById: new Map(notes.map((n) => [n.id, n])),
  };
}

describe('restructure input (confidentiality: summaries, never key point text)', () => {
  it('carries the outline, cut briefs, flags and group summaries only', () => {
    const { input, refs } = restructureInput(situation());
    const prompt = buildRestructureUserPrompt(input);
    expect(prompt).not.toContain(SECRET);
    expect(prompt).toContain('GROUP g1: 4 key points');
    expect(prompt).toContain('topics: evaluation');
    expect(prompt).toContain('c2 has too few key points (1;');
    expect(prompt).toMatch(/nearest chapters: c1/);
    // Briefs are cut short so the call stays small.
    expect(
      input.sections[0].subsections[0].chapters[0].brief.length,
    ).toBeLessThanOrEqual(281);
    expect(refs.get('c1')).toBe('ch1');
    expect(refs.get('g1')).toBe('n00');
  });

  it('parseOps maps refs to ids and drops anything unknown or malformed', () => {
    const { refs } = restructureInput(situation());
    const ops = parseOps(
      [
        { op: 'merge', node: 'c2', into: 'c1' },
        {
          op: 'add',
          group: 'g1',
          parent: 's1',
          after: 'c1',
          title: 'T',
          brief: 'B',
        },
        { op: 'move', node: 'c9', to: 's1', reason: 'x' }, // unknown ref
        { op: 'split', node: 'c1', parts: [{ title: 'a' }] }, // one part
        { op: 'explode', node: 'c1' },
        null,
      ],
      refs,
    );
    expect(ops).toEqual([
      { op: 'merge', node: 'ch2', into: 'ch1' },
      {
        op: 'add',
        group: 'n00',
        parent: 'sub',
        after: 'ch1',
        title: 'T',
        brief: 'B',
      },
    ]);
  });

  it('the fingerprint is stable for the same situation and changes with it', () => {
    const a = situation();
    expect(situationFingerprint(a)).toBe(situationFingerprint(situation()));
    const b = situation();
    b.thin = [];
    expect(situationFingerprint(b)).not.toBe(situationFingerprint(a));
  });

  it('partitionInTwo splits deterministically into two groups of at least the minimum', () => {
    const s = situation();
    const ids = [...s.noteById.keys()].slice(0, 12);
    const [a, b] = partitionInTwo(ids, s.noteById);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(b.length).toBeGreaterThanOrEqual(3);
    expect([...a, ...b].sort()).toEqual([...ids].sort());
    expect(partitionInTwo(ids, s.noteById)).toEqual([a, b]);
    expect(partitionInTwo(ids.slice(0, 4), s.noteById)[1]).toEqual([]);
  });
});

describe('preview reason lines', () => {
  it.each([
    [
      { mode: 'revise', reason: 'delta', added: [], removed: [] },
      2,
      0,
      [],
      '2 new key points',
    ],
    [
      { mode: 'revise', reason: 'delta', added: [], removed: [] },
      0,
      0,
      ['Old chapter'],
      'Takes in “Old chapter”',
    ],
    [
      { mode: 'write', reason: 'removed_document' },
      0,
      3,
      [],
      "3 key points removed; written again without the removed document's key points",
    ],
    [
      { mode: 'write', reason: 'compaction' },
      1,
      0,
      [],
      '1 new key point; a full rewrite after several revisions',
    ],
    [{ mode: 'write', reason: 'new' }, 5, 0, [], 'Not written yet'],
    [
      { mode: 'write', reason: 'brief_or_voice' },
      0,
      0,
      [],
      'Rewritten in the new voice',
    ],
  ] as const)('%j', (work, added, dropped, takesIn, line) => {
    expect(workReason(work as never, added, dropped, [...takesIn])).toBe(line);
  });
});
