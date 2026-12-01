import { HandbookChapterVersion } from '../entity/handbook-chapter-version.entity';
import { HandbookNode } from '../entity/handbook-node.entity';
import { HandbookRun } from '../entity/handbook-run.entity';
import { HandbookVersion } from '../entity/handbook-version.entity';
import {
  HandbookChangeGrade,
  HandbookRunKind,
  HandbookRunStatus,
  HandbookVersionStatus,
} from '../enum/handbook.enum';
import {
  adminChapter,
  adminNode,
  overviewState,
} from '../service/handbook-book.service';
import { HandbookRunService } from '../service/handbook-run.service';
import { versionRow } from '../service/handbook-version.service';

/**
 * Leak test for the admin DTOs that cross to the browser (plans/book-ai §5a): they are built field
 * by field, so even when the entity in hand carries key-point text, note ids, a source id or a
 * brief, none of it appears in the response. CONTRACT.md lists exactly what each view may carry.
 */
const SENTINEL_NOTE = 'SENTINEL-KEY-POINT-TEXT';
const SENTINEL_NOTE_ID = '11111111-2222-3333-4444-555555555555';
const SENTINEL_SOURCE = '99999999-8888-7777-6666-555555555555';
const SENTINEL_BRIEF = 'SENTINEL-BRIEF Not covered here: x';

const leaks = (v: unknown) => {
  const s = JSON.stringify(v);
  return [
    SENTINEL_NOTE,
    SENTINEL_NOTE_ID,
    SENTINEL_SOURCE,
    SENTINEL_BRIEF,
  ].filter((x) => s.includes(x));
};

describe('handbook admin DTOs carry no key-point material', () => {
  const node = Object.assign(new HandbookNode(), {
    id: 'n1',
    parentId: 'p1',
    type: 'chapter',
    title: 'How models learn',
    slug: 'how-models-learn',
    brief: SENTINEL_BRIEF,
    level: 'beginner',
    hidden: false,
    prerequisiteIds: [],
    // smuggled extras, as a careless spread would carry them
    noteIds: [SENTINEL_NOTE_ID],
    text: SENTINEL_NOTE,
    sourceId: SENTINEL_SOURCE,
  });
  const cv = Object.assign(new HandbookChapterVersion(), {
    id: 'cv1',
    nodeId: 'n1',
    revision: 2,
    title: 'How models learn',
    bodyMd: '## Why it matters\n\nBody.',
    inShort: 'Short.',
    takeaways: ['a', 'b', 'c'],
    glossary: [],
    relatedNodeIds: [],
    noteIds: [SENTINEL_NOTE_ID],
    inputHash: 'x'.repeat(64),
    changeGrade: HandbookChangeGrade.MEANINGFUL,
    whatChanged: 'Now covers evaluation',
    wordCount: 900,
    readingMinutes: 4,
    createdAt: new Date('2026-12-01T00:00:00Z'),
  });

  it('AdminNode and AdminChapter', () => {
    const n = adminNode(node, cv);
    expect(Object.keys(n).sort()).toEqual(
      [
        'hidden',
        'id',
        'lastChange',
        'level',
        'parentId',
        'readingMinutes',
        'revision',
        'slug',
        'title',
        'type',
      ].sort(),
    );
    expect(leaks(n)).toEqual([]);
    const c = adminChapter(node, cv, [cv]);
    expect(leaks(c)).toEqual([]);
    expect(c.history).toEqual([
      {
        revision: 2,
        grade: 'meaningful',
        whatChanged: 'Now covers evaluation',
        at: '2026-12-01T00:00:00.000Z',
      },
    ]);
  });

  it('VersionRow', () => {
    const v = Object.assign(new HandbookVersion(), {
      id: 'v1',
      number: 3,
      status: HandbookVersionStatus.PUBLISHED,
      summary: {
        added: 1,
        updated: 2,
        merged: 0,
        removed: 0,
        extra: SENTINEL_NOTE,
      },
      costUsd: '1.2345',
      restoredFromNumber: null,
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      runId: SENTINEL_SOURCE,
    });
    const r = versionRow(v);
    expect(leaks(r)).toEqual([]);
    expect(r).toEqual({
      id: 'v1',
      number: 3,
      status: 'published',
      publishedAt: '2026-12-01T00:00:00.000Z',
      summary: { added: 1, updated: 2, merged: 0, removed: 0 },
      costUsd: 1.2345,
      restoredFrom: null,
    });
  });

  it('Run (cursor, estimate and preview stay server-side)', async () => {
    const svc = Object.create(
      HandbookRunService.prototype,
    ) as HandbookRunService;
    (svc as unknown as { dataSource: unknown }).dataSource = {
      query: async () => [{ c: 4 }],
    };
    const run = Object.assign(new HandbookRun(), {
      id: 'r1',
      handbookId: 'b1',
      kind: HandbookRunKind.FIRST,
      status: HandbookRunStatus.PAUSED_CAP,
      phase: 'writing',
      progress: { done: 4, total: 9 },
      spentUsd: '3.14159',
      capUsd: '3.00',
      cursor: { noteIds: [SENTINEL_NOTE_ID], text: SENTINEL_NOTE },
      estimate: { note: SENTINEL_NOTE },
      preview: { changed: [{ title: SENTINEL_NOTE }] },
      issues: [
        { code: 'word_count', nodeId: 'n1', title: 'T', text: SENTINEL_NOTE },
      ],
      errorCode: 'cap_reached',
      createdBy: 7,
    });
    const view = await svc.view(run);
    expect(leaks(view)).toEqual([]);
    expect(view.spentUsd).toBe(3.14);
    expect(view.keptChapters).toBe(4);
    expect(view.issues).toEqual([
      { code: 'word_count', nodeId: 'n1', title: 'T' },
    ]);
  });
});

describe('Overview state (CONTRACT order)', () => {
  const base = {
    documents: 3,
    reading: 0,
    ready: 3,
    pending: 0,
    runStatus: null,
    hasPublished: true,
  };
  it.each([
    [{ documents: 0 }, 'empty'],
    [{ reading: 1 }, 'reading'],
    // A run in flight or waiting for the admin outranks a document being read.
    [{ reading: 1, runStatus: HandbookRunStatus.RUNNING }, 'running'],
    [{ reading: 1, runStatus: HandbookRunStatus.PAUSED_CAP }, 'paused_cap'],
    [{ reading: 1, runStatus: HandbookRunStatus.FAILED }, 'failed'],
    [{ reading: 1, runStatus: HandbookRunStatus.HELD }, 'held'],
    [{ reading: 1, runStatus: HandbookRunStatus.DONE }, 'reading'],
    [{ runStatus: HandbookRunStatus.RUNNING }, 'running'],
    [{ runStatus: HandbookRunStatus.PAUSED_CAP }, 'paused_cap'],
    [{ runStatus: HandbookRunStatus.FAILED }, 'failed'],
    [{ runStatus: HandbookRunStatus.HELD }, 'held'],
    [{ hasPublished: false }, 'ready_first'],
    [{ pending: 2 }, 'pending'],
    [{}, 'up_to_date'],
  ])('%j → %s', (patch, state) => {
    expect(overviewState({ ...base, ...patch })).toBe(state);
  });
});
