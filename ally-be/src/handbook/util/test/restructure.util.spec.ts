import {
  liveTarget,
  mergedChapterIds,
  planRestructure,
  redirectsFor,
  RestructureContext,
  RestructureOp,
  restructureLimit,
  SimNode,
  thinChapterFixes,
} from '../restructure.util';
import { SnapshotRow } from '../run.util';

/** A synthetic tree: one section, s1 with chapters a1..a5, s2 with b1..b4; 4 key points each. */
function tree(over: Partial<Record<string, Partial<SimNode>>> = {}): SimNode[] {
  const node = (
    id: string,
    parentId: string | null,
    type: SimNode['type'],
    position: number,
    notes = 0,
  ): SimNode => ({
    id,
    parentId,
    type,
    title: `Title ${id}`,
    slug: `slug-${id}`,
    brief: 'Scope of it.\nNot covered here: others.',
    level: 'beginner',
    position,
    prerequisiteIds: [],
    noteIds: Array.from({ length: notes }, (_, i) => `${id}-n${i}`),
    hidden: false,
    status: 'active',
    mergedIntoId: null,
    ...(over[id] ?? {}),
  });
  return [
    node('x', null, 'section', 0),
    node('s1', 'x', 'subsection', 0),
    node('s2', 'x', 'subsection', 1),
    ...['a1', 'a2', 'a3', 'a4', 'a5'].map((id, i) =>
      node(id, 's1', 'chapter', i, 4),
    ),
    ...['b1', 'b2', 'b3', 'b4'].map((id, i) => node(id, 's2', 'chapter', i, 4)),
  ];
}

function context(limit = 10): RestructureContext {
  let n = 0;
  return {
    groups: new Map([
      ['g1', ['o1', 'o2', 'o3', 'o4']],
      ['g2', ['p1', 'p2']],
    ]),
    partition: (ids) => {
      const s = [...ids].sort();
      return [
        s.slice(0, Math.ceil(s.length / 2)),
        s.slice(Math.ceil(s.length / 2)),
      ];
    },
    levelOf: () => 'beginner',
    newId: () => `new${++n}`,
    limit,
  };
}

const byId = (nodes: SimNode[]) => new Map(nodes.map((n) => [n.id, n]));
const kidsOf = (nodes: SimNode[], parent: string) =>
  nodes
    .filter((n) => n.parentId === parent && n.status === 'active')
    .sort((a, b) => a.position - b.position)
    .map((n) => n.id);

describe('planRestructure: each operation, validated in code (§7.4)', () => {
  it('add: a new chapter from an orphan group, placed after the named chapter', () => {
    const plan = planRestructure(
      tree(),
      [
        {
          op: 'add',
          group: 'g1',
          parent: 's1',
          after: 'a2',
          title: 'How small tests help',
          brief: 'What it covers.',
        },
      ],
      context(),
    );
    expect(plan.applied).toHaveLength(1);
    const created = plan.nodes.find((n) => n.created)!;
    expect(kidsOf(plan.nodes, 's1')).toEqual([
      'a1',
      'a2',
      created.id,
      'a3',
      'a4',
      'a5',
    ]);
    expect(created.slug).toBe('how-small-tests-help');
    expect(created.noteIds).toEqual(['o1', 'o2', 'o3', 'o4']);
    expect(created.brief).toMatch(/Not covered here/);
  });

  it.each<[string, RestructureOp, string]>([
    [
      'a title over 7 words',
      {
        op: 'add',
        group: 'g1',
        parent: 's1',
        after: null,
        title: 'One two three four five six seven eight',
        brief: 'b',
      },
      'bad_title',
    ],
    [
      'a group too small for a chapter',
      {
        op: 'add',
        group: 'g2',
        parent: 's1',
        after: null,
        title: 'Ok',
        brief: 'b',
      },
      'too_few_key_points',
    ],
    [
      'a chapter added under a section (3 levels exactly)',
      {
        op: 'add',
        group: 'g1',
        parent: 'x',
        after: null,
        title: 'Ok',
        brief: 'b',
      },
      'wrong_type',
    ],
    [
      'an unknown node',
      { op: 'rename', node: 'nope', title: 'New name' },
      'unknown_node',
    ],
    [
      'a move without a reason',
      { op: 'move', node: 'a5', to: 's2', after: null, reason: '' },
      'missing_reason',
    ],
    [
      'a chapter moved under a section',
      {
        op: 'move',
        node: 'a5',
        to: 'x',
        after: null,
        reason: 'it fits better there',
      },
      'wrong_type',
    ],
    [
      'a split of a chapter too small to halve',
      {
        op: 'split',
        node: 'a1',
        parts: [
          { title: 'Part one', brief: 'b' },
          { title: 'Part two', brief: 'b' },
        ],
      },
      'too_few_key_points',
    ],
    ['deleting a subsection', { op: 'delete', node: 's1' }, 'wrong_type'],
    [
      'a rename that changes nothing',
      { op: 'rename', node: 'a1', title: 'Title a1' },
      'no_change',
    ],
  ])('rejects %s', (_label, op, reason) => {
    const plan = planRestructure(tree(), [op], context());
    expect(plan.applied).toEqual([]);
    expect(plan.rejected).toEqual([{ op, reason }]);
  });

  it('rejects an add into a subsection that already has 9 children', () => {
    const nodes = tree();
    for (let i = 0; i < 4; i++) {
      nodes.push({ ...nodes[3], id: `extra${i}`, position: 10 + i });
    }
    const plan = planRestructure(
      nodes,
      [
        {
          op: 'add',
          group: 'g1',
          parent: 's1',
          after: null,
          title: 'Ok',
          brief: 'b',
        },
      ],
      context(),
    );
    expect(plan.rejected[0].reason).toBe('too_many_children');
  });

  it('never touches a chapter the admin has hidden', () => {
    const plan = planRestructure(
      tree({ a1: { hidden: true } }),
      [{ op: 'rename', node: 'a1', title: 'Another name' }],
      context(),
    );
    expect(plan.rejected[0].reason).toBe('hidden');
  });

  it('split: the first part keeps the id (readers’ progress), the second is new after it', () => {
    const nodes = tree({
      a1: { noteIds: Array.from({ length: 8 }, (_, i) => `a1-n${i}`) },
    });
    const plan = planRestructure(
      nodes,
      [
        {
          op: 'split',
          node: 'a1',
          parts: [
            { title: 'The first idea', brief: 'b1' },
            { title: 'The second idea', brief: 'b2' },
          ],
        },
      ],
      context(),
    );
    const m = byId(plan.nodes);
    expect(m.get('a1')!.title).toBe('The first idea');
    expect(m.get('a1')!.noteIds).toHaveLength(4);
    const second = plan.nodes.find((n) => n.created)!;
    expect(second.noteIds).toHaveLength(4);
    expect(kidsOf(plan.nodes, 's1').slice(0, 2)).toEqual(['a1', second.id]);
    expect(m.get('a1')!.renamed).toBe(true);
  });

  it('merge: tombstones the chapter, its key points go to the target, merge target recorded', () => {
    const plan = planRestructure(
      tree(),
      [{ op: 'merge', node: 'a5', into: 'a4' }],
      context(),
    );
    const m = byId(plan.nodes);
    expect(m.get('a5')!.status).toBe('tombstoned');
    expect(m.get('a5')!.mergedIntoId).toBe('a4');
    expect(m.get('a4')!.noteIds).toHaveLength(8);
    expect(m.get('a5')!.noteIds).toEqual([]);
  });

  it('a merge that would leave a subsection under 4 children is rolled back (IA limits)', () => {
    const op: RestructureOp = { op: 'merge', node: 'b4', into: 'b3' };
    const plan = planRestructure(tree(), [op], context());
    expect(plan.applied).toEqual([]);
    expect(plan.rejected).toEqual([{ op, reason: 'ia_limits' }]);
    expect(byId(plan.nodes).get('b4')!.status).toBe('active');
  });

  it('move with a reason; the moved chapter keeps its slug unless it collides', () => {
    const plan = planRestructure(
      tree({ b1: { slug: 'slug-a5' } }),
      [
        {
          op: 'move',
          node: 'a5',
          to: 's2',
          after: 'b1',
          reason: 'Readers need it after the basics',
        },
      ],
      context(),
    );
    expect(kidsOf(plan.nodes, 's2')).toEqual(['b1', 'a5', 'b2', 'b3', 'b4']);
    expect(byId(plan.nodes).get('a5')!.slug).toBe('slug-a5-2');
    expect(byId(plan.nodes).get('b1')!.slug).toBe('slug-a5');
  });

  it('rename: new title, new slug; a subsection rename is allowed too', () => {
    const plan = planRestructure(
      tree(),
      [
        { op: 'rename', node: 'a1', title: 'A clearer name' },
        { op: 'rename', node: 's2', title: 'Using it well' },
      ],
      context(),
    );
    const m = byId(plan.nodes);
    expect(m.get('a1')!.slug).toBe('a-clearer-name');
    expect(m.get('s2')!.slug).toBe('using-it-well');
  });

  it('delete: tombstoned, key points released to the pool (no merge target)', () => {
    const plan = planRestructure(
      tree(),
      [{ op: 'delete', node: 'a5' }],
      context(),
    );
    const a5 = byId(plan.nodes).get('a5')!;
    expect(a5.status).toBe('tombstoned');
    expect(a5.mergedIntoId).toBeNull();
    expect(a5.noteIds).toEqual([]);
  });

  it('is rate-limited per run; a required fix is exempt', () => {
    const ops: RestructureOp[] = [
      { op: 'rename', node: 'a1', title: 'First new name' },
      { op: 'rename', node: 'a2', title: 'Second new name' },
      { op: 'rename', node: 'a3', title: 'Third new name', required: true },
    ];
    const plan = planRestructure(tree(), ops, context(1));
    expect(plan.applied).toEqual([ops[0], ops[2]]);
    expect(plan.rejected).toEqual([{ op: ops[1], reason: 'rate_limit' }]);
    expect(restructureLimit(11)).toBe(1);
    expect(restructureLimit(250)).toBe(25);
  });

  it('prerequisites follow a merge and never point forwards or at a removed chapter', () => {
    const over = {
      b1: { prerequisiteIds: ['a5', 'a3'] },
      a2: { prerequisiteIds: ['b2'] },
    };
    const merged = planRestructure(
      tree(over),
      [{ op: 'merge', node: 'a5', into: 'a4' }],
      context(),
    );
    expect(byId(merged.nodes).get('b1')!.prerequisiteIds).toEqual(['a4', 'a3']);
    expect(byId(merged.nodes).get('a2')!.prerequisiteIds).toEqual([]); // b2 comes later
    const deleted = planRestructure(
      tree(over),
      [{ op: 'delete', node: 'a3' }],
      context(),
    );
    expect(byId(deleted.nodes).get('b1')!.prerequisiteIds).toEqual(['a5']);
  });

  it('liveTarget follows a chain of merges to a live node', () => {
    const m = new Map([
      ['a', { status: 'tombstoned', mergedIntoId: 'b' }],
      ['b', { status: 'tombstoned', mergedIntoId: 'c' }],
      ['c', { status: 'active', mergedIntoId: null }],
    ]);
    expect(liveTarget(m, 'a')).toBe('c');
    expect(
      liveTarget(
        new Map([['a', { status: 'tombstoned', mergedIntoId: null }]]),
        'a',
      ),
    ).toBeNull();
  });
});

describe('thinChapterFixes: the remove-a-document flow (§7.9)', () => {
  const sim = () => 0.5;

  it('an empty chapter is deleted', () => {
    const fixes = thinChapterFixes(
      tree({ a3: { noteIds: [] } }),
      [],
      context(),
      sim,
    );
    expect(fixes).toEqual([{ op: 'delete', node: 'a3', required: true }]);
  });

  it('a thin chapter merges into the most similar sibling', () => {
    const similarity = (a: string[], b: string[]) =>
      b[0]?.startsWith('a2') ? 0.9 : 0.1;
    const fixes = thinChapterFixes(
      tree({ a3: { noteIds: ['a3-n0', 'a3-n1'] } }),
      [],
      context(),
      similarity,
    );
    expect(fixes).toEqual([
      { op: 'merge', node: 'a3', into: 'a2', required: true },
    ]);
  });

  it('when the subsection is at the minimum, the merge is paired with folding it into a sibling subsection', () => {
    const base = tree({ b2: { noteIds: ['b2-n0'] } });
    const fixes = thinChapterFixes(base, [], context(), sim);
    expect(fixes.map((f) => f.op)).toEqual(['merge', 'merge']);
    expect(fixes[1]).toMatchObject({ node: 's2', into: 's1' });
    const plan = planRestructure(base, fixes, context());
    expect(kidsOf(plan.nodes, 's1')).toHaveLength(8);
    expect(byId(plan.nodes).get('s2')!.status).toBe('tombstoned');
  });

  it('nothing to fix → no ops; an unfixable chapter stays (the gate holds it)', () => {
    expect(thinChapterFixes(tree(), [], context(), sim)).toEqual([]);
    // s1 is full (9) and s2 at the minimum (4): no merge keeps s2 at 4, no fold fits in s1.
    const small = tree({ b2: { noteIds: ['b2-n0'] } });
    for (let i = 6; i <= 9; i++) {
      small.push({ ...small[3], id: `a${i}`, slug: `slug-a${i}`, position: i });
    }
    expect(thinChapterFixes(small, [], context(), sim)).toEqual([]);
  });
});

describe('redirects at publish', () => {
  const row = (
    nodeId: string,
    parentId: string | null,
    type: string,
    slug: string,
  ): SnapshotRow => ({
    nodeId,
    parentId,
    type,
    slug,
    title: slug,
    position: 0,
    level: 'beginner',
    prerequisiteIds: [],
    chapterVersionId: type === 'chapter' ? `cv-${nodeId}` : null,
  });
  const prev = [
    row('x', null, 'section', 'basics'),
    row('s1', 'x', 'subsection', 'models'),
    row('c1', 's1', 'chapter', 'how-models-learn'),
    row('c2', 's1', 'chapter', 'training-data'),
    row('c3', 's1', 'chapter', 'old-topic'),
    row('c4', 's1', 'chapter', 'stays-put'),
  ];

  it('moved (renamed), merged (into its target) and removed (to its parent); unchanged paths need none', () => {
    const next = [
      row('x', null, 'section', 'basics'),
      row('s1', 'x', 'subsection', 'models'),
      row('c1', 's1', 'chapter', 'how-ai-models-learn'),
      row('c4', 's1', 'chapter', 'stays-put'),
    ];
    const merged = new Map<string, string | null>([
      ['c2', 'c1'],
      ['c3', null],
    ]);
    expect(redirectsFor(prev, next, merged)).toEqual([
      {
        fromPath: 'basics/models/how-models-learn',
        nodeId: 'c1',
        reason: 'moved',
      },
      {
        fromPath: 'basics/models/training-data',
        nodeId: 'c1',
        reason: 'merged',
      },
      { fromPath: 'basics/models/old-topic', nodeId: 's1', reason: 'removed' },
    ]);
    expect([...mergedChapterIds(prev, next, merged)]).toEqual(['c2']);
  });

  it('a section rename moves every chapter path under it', () => {
    const next = prev.map((r) =>
      r.nodeId === 'x' ? { ...r, slug: 'foundations' } : r,
    );
    const out = redirectsFor(prev, next, new Map());
    expect(out).toHaveLength(4);
    expect(out.every((r) => r.reason === 'moved')).toBe(true);
  });

  it('a path that is live again in the new version gets no redirect', () => {
    const next = [
      row('x', null, 'section', 'basics'),
      row('s1', 'x', 'subsection', 'models'),
      row('c9', 's1', 'chapter', 'old-topic'),
    ];
    const out = redirectsFor(prev, next, new Map());
    expect(out.find((r) => r.fromPath.endsWith('old-topic'))).toBeUndefined();
  });
});
