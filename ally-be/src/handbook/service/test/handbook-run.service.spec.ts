import { HANDBOOK_WAITING_MESSAGE } from '../../constants/handbook-generation.constants';
import { HandbookRunKind, HandbookRunStatus } from '../../enum/handbook.enum';
import { inputHash } from '../../util/outline.util';
import { HandbookRunService } from '../handbook-run.service';

/**
 * The orphan pool and the Overview's "pending": a document whose key points all stay waiting (no
 * chapter took them in) is still a document an update has considered. The service is real, its
 * collaborators are stubs, so these pin the decisions: what marks a document considered, what
 * never does, and that a preview with nothing to do asks no model. Fixtures are synthetic.
 */
const BOOK = {
  id: 'hb1',
  slug: 'demo',
  title: 'Demo',
  voice: 'balanced',
  defaultCapUsd: '5.00',
};
const note = (id: string) => ({
  id,
  kind: 'claim',
  level: 'beginner',
  text: `synthetic ${id}`,
  topicHint: 'topic',
  vector: Float32Array.from([1, 0, 0]),
});
const IDS = ['a', 'b', 'c'];
const CHAPTER = {
  id: 'ch1',
  parentId: 'sub',
  type: 'chapter',
  title: 'Chapter one',
  slug: 'chapter-one',
  brief: 'A brief.',
  level: 'beginner',
  position: 0,
  prerequisiteIds: [],
  hidden: false,
  noteIds: IDS,
};
type Group = { id: string; noteIds: string[]; centroid: Float32Array };
const group = (noteIds: string[]): Group => ({
  id: noteIds[0],
  noteIds,
  centroid: new Float32Array(3),
});
const emptyPlan = {
  merged: [],
  removed: [],
  groups: [] as Group[],
  mergedInto: new Map<string, string>(),
  removedIds: [] as string[],
  needsModel: false,
  noteById: new Map<string, { topicHint: string }>(),
};

function build(
  over: {
    published?: { id: string } | null;
    added?: Map<string, string[]>;
    orphans?: string[];
    plan?: Partial<typeof emptyPlan>;
    unconsidered?: string[];
  } = {},
) {
  const published =
    over.published === undefined ? { id: 'v1' } : over.published;
  const calls = { modelish: [] as string[], considered: [] as unknown[][] };
  const noteList = [...IDS, ...(over.orphans ?? [])].map(note);
  const manager = {
    query: jest.fn(async () => []),
    create: jest.fn((_e: unknown, v: unknown) => v),
    save: jest.fn(async (v: Record<string, unknown>) => ({ ...v, id: 'run1' })),
  };
  const dataSource = {
    transaction: jest.fn(async (fn: (m: typeof manager) => unknown) =>
      fn(manager),
    ),
    query: jest.fn(async () => []),
  };
  const tree = {
    published: jest.fn(async () => published),
    notes: jest.fn(async () => noteList),
    activeTree: jest.fn(async () => [CHAPTER]),
    latestVersions: jest.fn(
      async () =>
        new Map([
          [
            'ch1',
            {
              noteIds: IDS,
              inputHash: inputHash(IDS, CHAPTER.brief, BOOK.voice),
            },
          ],
        ]),
    ),
    revisionsSinceWrite: jest.fn(async () => new Map()),
  };
  const outline = {
    assign: jest.fn(async () => ({
      added: over.added ?? new Map<string, string[]>(),
      orphans: (over.orphans ?? []).map(note),
      ambiguous: 0,
    })),
    sortFirst: jest.fn(async () => calls.modelish.push('sortFirst')),
    outline: jest.fn(async () => calls.modelish.push('outline')),
  };
  const restructure = {
    preview: jest.fn(async () => ({ ...emptyPlan, ...(over.plan ?? {}) })),
    run: jest.fn(async () => calls.modelish.push('restructure')),
  };
  const writer = { write: jest.fn(async () => calls.modelish.push('write')) };
  const versions = {
    unconsideredSourceIds: jest.fn(async () => over.unconsidered ?? ['s1']),
    markConsidered: jest.fn(async (...a: unknown[]) => {
      calls.considered.push(a);
    }),
  };
  const service = new HandbookRunService(
    dataSource as never,
    { findOne: jest.fn(async () => BOOK) } as never,
    { findOne: jest.fn(async () => null) } as never,
    tree as never,
    outline as never,
    writer as never,
    versions as never,
    restructure as never,
  );
  return { service, calls, outline, restructure, writer };
}

describe('update preview: nothing to do is said plainly and costs nothing', () => {
  it('counts the waiting key points, marks the documents considered, asks no model', async () => {
    const t = build({ orphans: ['o1', 'o2'], unconsidered: ['s1', 's2'] });
    const p = await t.service.preview('demo', 1);

    expect(p.nothingToDo).toBe(true);
    expect(p.changed).toEqual([]);
    expect(p.added).toEqual([]);
    expect(p.merged).toEqual([]);
    expect(p.removed).toEqual([]);
    expect(p.estimate.chapters).toBe(0);
    expect(p.estimate.highUsd).toBe(0);
    expect(p.waiting).toEqual({
      keyPoints: 2,
      message: HANDBOOK_WAITING_MESSAGE,
    });
    expect(t.calls.considered).toEqual([['hb1', 'v1', ['s1', 's2']]]);
    // No model, no writing, no sorting: a preview is embeddings and arithmetic.
    expect(t.calls.modelish).toEqual([]);
    expect(t.writer.write).not.toHaveBeenCalled();
    expect(t.restructure.run).not.toHaveBeenCalled();
    expect(t.outline.assign).toHaveBeenCalledWith('hb1', false);
  });

  it('is repeatable: previewing again changes nothing and still costs nothing', async () => {
    const t = build({ orphans: ['o1'] });
    const first = await t.service.preview('demo', 1);
    const second = await t.service.preview('demo', 1);
    expect(second.nothingToDo).toBe(true);
    expect(second.waiting).toEqual(first.waiting);
    expect(second.estimate).toEqual(first.estimate);
    expect(t.calls.modelish).toEqual([]);
  });

  it('says nothing about waiting when no key point waits', async () => {
    const p = await build().service.preview('demo', 1);
    expect(p.nothingToDo).toBe(true);
    expect(p.waiting).toEqual({ keyPoints: 0, message: null });
  });

  it('marks nothing when the update would change a chapter', async () => {
    const t = build({ added: new Map([['ch1', ['n9']]]), orphans: ['n9'] });
    const p = await t.service.preview('demo', 1);
    expect(p.nothingToDo).toBe(false);
    expect(p.changed).toHaveLength(1);
    expect(t.calls.considered).toEqual([]);
  });

  it('marks nothing while the outline step may still act on the situation', async () => {
    const t = build({ orphans: ['o1'], plan: { needsModel: true } });
    const p = await t.service.preview('demo', 1);
    expect(p.nothingToDo).toBe(false);
    expect(t.calls.considered).toEqual([]);
  });

  it('proposes a group the outline step will be asked about; only the rest wait', async () => {
    const t = build({
      orphans: ['o1', 'o2', 'o3', 'o4'],
      plan: { needsModel: true, groups: [group(['o1', 'o2', 'o3'])] },
    });
    const p = await t.service.preview('demo', 1);
    expect(p.added).toHaveLength(1);
    expect(p.nothingToDo).toBe(false);
    expect(p.waiting.keyPoints).toBe(1);
    expect(t.calls.considered).toEqual([]);
  });

  it('a group the model already saw in this same situation waits instead of being proposed again', async () => {
    const t = build({
      orphans: ['o1', 'o2', 'o3'],
      // needsModel false: same situation as an earlier run, so it is never asked twice
      plan: { needsModel: false, groups: [group(['o1', 'o2', 'o3'])] },
    });
    const p = await t.service.preview('demo', 1);
    expect(p.added).toEqual([]);
    expect(p.nothingToDo).toBe(true);
    expect(p.waiting.keyPoints).toBe(3);
    expect(t.calls.considered).toHaveLength(1);
  });

  it('a first generation is never "nothing to do" and marks nothing', async () => {
    const t = build({ published: null });
    const p = await t.service.preview('demo', 1);
    expect(p.firstGeneration).toBe(true);
    expect(p.nothingToDo).toBe(false);
    expect(p.waiting).toEqual({ keyPoints: 0, message: null });
    expect(t.calls.considered).toEqual([]);
  });
});

describe('a run marks the documents it considered, only when it finished', () => {
  function runTime(opts: {
    same?: boolean;
    issues?: { code: string }[];
    cursor?: Record<string, unknown>;
    cancelledAfterCheck?: boolean;
  }) {
    const run = {
      id: 'run1',
      handbookId: 'hb1',
      kind: HandbookRunKind.UPDATE,
      status: HandbookRunStatus.RUNNING,
      spentUsd: '0.5',
      cursor: opts.cursor ?? {
        recheckOnly: true,
        consideredSources: ['s1', 's2'],
      },
    };
    const calls = {
      considered: [] as unknown[][],
      published: [] as unknown[][],
    };
    // Status reads: the first (before checking) is running; later ones may say cancelled.
    let statusReads = 0;
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        if (!sql.includes('SELECT "status"')) return [];
        statusReads += 1;
        return [
          {
            status:
              opts.cancelledAfterCheck && statusReads > 1
                ? HandbookRunStatus.CANCELLED
                : statusReads > 1 && opts.same
                  ? HandbookRunStatus.DONE
                  : HandbookRunStatus.RUNNING,
          },
        ];
      }),
    };
    const versions = {
      check: jest.fn(async () => ({ rows: [], issues: opts.issues ?? [] })),
      sameAsPublished: jest.fn(async () => (opts.same ? { id: 'v1' } : null)),
      createDraft: jest.fn(async () => ({ id: 'v2' })),
      publish: jest.fn(async (...a: unknown[]) => {
        calls.published.push(a);
      }),
      markConsidered: jest.fn(async (...a: unknown[]) => {
        calls.considered.push(a);
      }),
    };
    const service = new HandbookRunService(
      dataSource as never,
      { findOneOrFail: async () => BOOK } as never,
      { findOne: async () => run, findOneOrFail: async () => run } as never,
      {} as never,
      {} as never,
      {} as never,
      versions as never,
      {} as never,
    );
    return { service, calls };
  }

  it('publishing passes the considered documents to the publish transaction', async () => {
    const t = runTime({});
    await t.service.execute('run1');
    expect(t.calls.published).toEqual([['hb1', 'v2', 0.5, ['s1', 's2']]]);
  });

  it('a run that finds nothing to change still records its documents as considered', async () => {
    const t = runTime({ same: true });
    await t.service.execute('run1');
    expect(t.calls.considered).toEqual([['hb1', 'v1', ['s1', 's2']]]);
    expect(t.calls.published).toEqual([]);
  });

  it('a cancel that lands first marks nothing', async () => {
    const t = runTime({ same: true, cancelledAfterCheck: true });
    await t.service.execute('run1');
    expect(t.calls.considered).toEqual([]);
    expect(t.calls.published).toEqual([]);
  });

  it('a held run (a quality gate failed) marks nothing and publishes nothing', async () => {
    const t = runTime({ issues: [{ code: 'word_count' }] });
    await t.service.execute('run1');
    expect(t.calls.considered).toEqual([]);
    expect(t.calls.published).toEqual([]);
  });

  it('a run from before documents were recorded relies on the publish rule alone', async () => {
    const t = runTime({ cursor: { recheckOnly: true } });
    await t.service.execute('run1');
    expect(t.calls.published).toEqual([['hb1', 'v2', 0.5, []]]);
  });
});
