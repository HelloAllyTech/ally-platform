import { HttpException } from '@nestjs/common';
import {
  HandbookFeedbackKind,
  HandbookFeedbackStatus,
} from '../../enum/handbook.enum';
import {
  ChapterMetaRow,
  ChapterBodyRow,
  HandbookPublicStoreService,
  PublicBookRow,
} from '../handbook-public-store.service';
import {
  HANDBOOK_UNAVAILABLE_MESSAGE,
  HandbookPublicService,
} from '../handbook-public.service';
import { SnapshotRow } from '../../util/handbook-public.util';

/**
 * The public service over a fake store: the rules (visibility, paths, reading order, windowing,
 * sanitising, validation) and the allow-list. The SQL is checked against a real Postgres
 * separately (plans/book-ai/handbook-public-int.reference.ts).
 */

const NOW = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

// Things that exist in the database and must never reach a public response.
const SECRET = {
  keyPoint: 'SECRET-KEY-POINT-TEXT',
  noteId: 'note-id-secret',
  sourceId: 'source-id-secret',
  label: 'Document 042',
  alias: 'SECRET-ALIAS',
  brief: 'SECRET-BRIEF',
  hash: 'secret-input-hash',
  runId: 'run-id-secret',
  hiddenTitle: 'SECRET-HIDDEN-TITLE',
};

const node = (
  id: string,
  parentId: string | null,
  type: string,
  slug: string,
  position: number,
  extra: Partial<SnapshotRow> = {},
): SnapshotRow => ({
  id,
  parentId,
  type,
  slug,
  title: `Title ${slug}`,
  position,
  level: 'beginner',
  chapterVersionId: type === 'chapter' ? `cv-${id}` : null,
  hidden: false,
  ...extra,
});

const meta = (
  id: string,
  over: Partial<ChapterMetaRow> = {},
): ChapterMetaRow => ({
  nodeId: id,
  chapterVersionId: `cv-${id}`,
  revision: 3,
  readingMinutes: 5,
  writtenAt: daysAgo(1),
  meaningfulRevision: 2,
  meaningfulGrade: 'meaningful',
  meaningfulWhatChanged: `what changed in ${id}`,
  meaningfulAt: daysAgo(10),
  firstPublishedAt: daysAgo(90),
  ...over,
});

class FakeStore {
  book: PublicBookRow | null = {
    id: 'book-1',
    slug: 'ai',
    title: 'The Handbook',
    tagline: 'A tagline',
    aboutText: 'About',
    visibility: 'live',
    startPathNodeIds: ['c1', 'c3', 'cHidden', 'cUnder', 'c1'],
    newWindowDays: 30,
  };
  version: { id: string; number: number; publishedAt: Date } | null = {
    id: 'ver-2',
    number: 2,
    publishedAt: daysAgo(1),
  };
  rows: SnapshotRow[] = [
    node('s1', null, 'section', 'found', 0),
    node('ss1', 's1', 'subsection', 'models', 0),
    node('c1', 'ss1', 'chapter', 'learn', 0),
    node('c2', 'ss1', 'chapter', 'prompt', 1),
    node('c3', 's1', 'chapter', 'basics', 1, { level: 'intermediate' }),
    node('s2', null, 'section', 'build', 1),
    node('c4', 's2', 'chapter', 'eval', 0),
    node('c5', 's2', 'chapter', 'ship', 1),
    node('cHidden', 's2', 'chapter', 'archived', 2, {
      hidden: true,
      title: SECRET.hiddenTitle,
    }),
    node('s3', null, 'section', 'tools', 2),
    node('cLone', 's3', 'chapter', 'lonely', 0, { hidden: true }),
    node('sHid', null, 'section', 'secret', 3, { hidden: true }),
    node('cUnder', 'sHid', 'chapter', 'under', 0),
  ];
  metas = new Map<string, ChapterMetaRow>([
    [
      'c1',
      meta('c1', {
        meaningfulGrade: 'meaningful',
        meaningfulAt: daysAgo(2),
        revision: 4,
        meaningfulRevision: 4,
      }),
    ],
    [
      'c2',
      meta('c2', {
        meaningfulGrade: 'new',
        meaningfulAt: daysAgo(3),
        revision: 1,
        meaningfulRevision: 1,
      }),
    ],
    ['c3', meta('c3', { meaningfulGrade: 'major', meaningfulAt: daysAgo(40) })],
    ['c4', meta('c4', { meaningfulGrade: 'new', meaningfulAt: daysAgo(5) })],
    ['c5', meta('c5', { meaningfulGrade: 'new', meaningfulAt: daysAgo(6) })],
    ['cHidden', meta('cHidden', { meaningfulAt: daysAgo(1) })],
    ['cLone', meta('cLone')],
    ['cUnder', meta('cUnder', { meaningfulAt: daysAgo(1) })],
  ]);
  bodies = new Map<string, Partial<ChapterBodyRow>>();
  redirects = new Map<string, { nodeId: string; reason: string }>();
  searchRows: { chapterVersionId: string; nodeId: string; headline: string }[] =
    [];

  findBook = jest.fn(async (slug: string) =>
    this.book && this.book.slug === slug ? this.book : null,
  );
  publishedVersion = jest.fn(async () => this.version);
  snapshotRows = jest.fn(async () => this.rows);
  chapterMeta = jest.fn(async (_b: string, _v: string, nodeId?: string) =>
    [...this.metas.values()].filter((m) => !nodeId || m.nodeId === nodeId),
  );
  chapterBody = jest.fn(
    async (cvId: string): Promise<ChapterBodyRow | null> => {
      const nodeId = cvId.replace(/^cv-/, '');
      const m = this.metas.get(nodeId);
      if (!m) return null;
      return {
        chapterVersionId: cvId,
        nodeId,
        revision: m.revision,
        readingMinutes: m.readingMinutes,
        inShort: 'In short',
        bodyMd: '# Body',
        takeaways: ['One', 2, 'Two'],
        glossary: [{ term: 'T', definition: 'D' }, { term: 1 }, null],
        relatedNodeIds: ['c2', 'c1', 'cHidden', 'cUnder', 'ghost', 'c2', 'c5'],
        ...this.bodies.get(nodeId),
      };
    },
  );
  redirectFor = jest.fn(
    async (_b: string, path: string) =>
      this.redirects.get(path.toLowerCase()) ?? null,
  );
  search = jest.fn(async () => this.searchRows);
  insertFeedback = jest.fn(async () => undefined);
}

const status = async (p: Promise<unknown>): Promise<number> => {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HttpException).getStatus();
  }
};

describe('HandbookPublicService', () => {
  let store: FakeStore;
  let svc: HandbookPublicService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    store = new FakeStore();
    svc = new HandbookPublicService(
      store as unknown as HandbookPublicStoreService,
    );
  });
  afterEach(() => jest.useRealTimers());

  describe('availability: not live, no version, unknown', () => {
    const calls: [string, (s: HandbookPublicService) => Promise<unknown>][] = [
      ['front door', (s) => s.frontDoor('ai')],
      ['tree', (s) => s.tree('ai')],
      ['chapter', (s) => s.chapter('ai', ['found', 'basics'])],
      ['search', (s) => s.search('ai', 'models', undefined)],
      ['sitemap', (s) => s.sitemap('ai')],
      [
        'feedback',
        (s) =>
          s.submitFeedback('ai', {
            chapterId: 'c1',
            revision: 1,
            kind: HandbookFeedbackKind.WRONG,
          }),
      ],
    ];

    it.each(calls)(
      '%s answers 404 while the book is hidden',
      async (_n, call) => {
        store.book!.visibility = 'hidden';
        await expect(call(svc)).rejects.toMatchObject({
          message: HANDBOOK_UNAVAILABLE_MESSAGE,
        });
        expect(await status(call(svc))).toBe(404);
      },
    );

    it.each(calls)(
      '%s answers 404 with no published version',
      async (_n, call) => {
        store.version = null;
        expect(await status(call(svc))).toBe(404);
      },
    );

    it.each(calls)('%s answers 404 for an unknown book', async (_n, call) => {
      store.book = null;
      expect(await status(call(svc))).toBe(404);
    });

    it('does not read the tree of a hidden book', async () => {
      store.book!.visibility = 'hidden';
      await status(svc.tree('ai'));
      expect(store.snapshotRows).not.toHaveBeenCalled();
    });
  });

  describe('front door', () => {
    it('startPath keeps visible chapters, in order, deduped', async () => {
      const fd = await svc.frontDoor('ai');
      expect(fd.startPath.map((r) => r.id)).toEqual(['c1', 'c3']);
      expect(fd.startPath[0]).toEqual({
        id: 'c1',
        title: 'Title learn',
        path: 'found/models/learn',
        readingMinutes: 5,
      });
    });

    it('startPath is capped at 10', async () => {
      store.rows = [
        node('s', null, 'section', 'a', 0),
        ...Array.from({ length: 14 }, (_, i) =>
          node(`k${i}`, 's', 'chapter', `k${i}`, i),
        ),
      ];
      store.metas = new Map(
        store.rows
          .filter((r) => r.type === 'chapter')
          .map((r) => [r.id, meta(r.id)]),
      );
      store.book!.startPathNodeIds = store.rows.slice(1).map((r) => r.id);
      expect((await svc.frontDoor('ai')).startPath).toHaveLength(10);
    });

    it('sections are the visible top-level nodes with visible counts', async () => {
      const fd = await svc.frontDoor('ai');
      expect(fd.sections).toEqual([
        { id: 's1', title: 'Title found', path: 'found', chapterCount: 3 },
        { id: 's2', title: 'Title build', path: 'build', chapterCount: 2 },
      ]);
    });

    it('whatsNew: inside the window only, newest first, kind from the grade', async () => {
      const fd = await svc.frontDoor('ai');
      expect(fd.whatsNew.map((w) => [w.chapterId, w.kind])).toEqual([
        ['c1', 'updated'],
        ['c2', 'new'],
        ['c4', 'new'],
        ['c5', 'new'],
      ]);
      expect(fd.whatsNew[0]).toMatchObject({
        title: 'Title learn',
        path: 'found/models/learn',
        whatChanged: 'what changed in c1',
        at: daysAgo(2).toISOString(),
      });
    });

    it('whatsNew follows new_window_days and never lists hidden chapters', async () => {
      store.book!.newWindowDays = 4;
      expect(
        (await svc.frontDoor('ai')).whatsNew.map((w) => w.chapterId),
      ).toEqual(['c1', 'c2']);
      store.book!.newWindowDays = 60;
      const ids = (await svc.frontDoor('ai')).whatsNew.map((w) => w.chapterId);
      expect(ids).toContain('c3');
      expect(ids).not.toContain('cHidden');
      expect(ids).not.toContain('cUnder');
    });

    it('whatsNew is capped at 5', async () => {
      for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) {
        store.metas.set(id, meta(id, { meaningfulAt: daysAgo(1) }));
      }
      store.rows.push(node('c6', 's2', 'chapter', 'six', 5));
      store.metas.set('c6', meta('c6', { meaningfulAt: daysAgo(1) }));
      expect((await svc.frontDoor('ai')).whatsNew).toHaveLength(5);
    });

    it('skips a chapter with no meaningful revision', async () => {
      store.metas.set(
        'c1',
        meta('c1', { meaningfulAt: null, meaningfulRevision: null }),
      );
      expect(
        (await svc.frontDoor('ai')).whatsNew.map((w) => w.chapterId),
      ).not.toContain('c1');
    });
  });

  describe('tree and ETag', () => {
    it('lists visible nodes in tree order with chapter-only fields', async () => {
      const result = await svc.tree('ai');
      if (result.notModified) throw new Error('unexpected 304');
      const { nodes, version, newWindowDays } = result.body;
      expect([version, newWindowDays]).toEqual([2, 30]);
      expect(nodes.map((n) => n.path)).toEqual([
        'found',
        'found/models',
        'found/models/learn',
        'found/models/prompt',
        'found/basics',
        'build',
        'build/eval',
        'build/ship',
      ]);
      const section = nodes[0];
      expect(section).toEqual({
        id: 's1',
        parentId: null,
        type: 'section',
        slug: 'found',
        path: 'found',
        title: 'Title found',
        position: 0,
        level: null,
      });
      expect(nodes[2]).toMatchObject({
        type: 'chapter',
        level: 'beginner',
        readingMinutes: 5,
        revision: 4,
        meaningfulRevision: 4,
        whatChanged: 'what changed in c1',
        firstPublishedAt: daysAgo(90).toISOString(),
        lastUpdatedAt: daysAgo(2).toISOString(),
      });
    });

    it('answers notModified for a matching If-None-Match, without reading chapter facts', async () => {
      const first = await svc.tree('ai');
      store.chapterMeta.mockClear();
      const second = await svc.tree('ai', first.etag);
      expect(second).toEqual({ notModified: true, etag: first.etag });
      expect(store.chapterMeta).not.toHaveBeenCalled();
    });

    it('a new published version changes the ETag', async () => {
      const first = await svc.tree('ai');
      store.version = { ...store.version!, id: 'ver-3', number: 3 };
      const second = await svc.tree('ai', first.etag);
      expect(second.notModified).toBe(false);
      expect(second.etag).not.toBe(first.etag);
    });

    it('hiding a chapter changes the ETag too, so a takedown is not served from cache', async () => {
      const first = await svc.tree('ai');
      store.rows = store.rows.map((r) =>
        r.id === 'c5' ? { ...r, hidden: true } : r,
      );
      const second = await svc.tree('ai', first.etag);
      if (second.notModified) throw new Error('stale 304 after a takedown');
      expect(second.body.nodes.map((n) => n.id)).not.toContain('c5');
    });
  });

  describe('chapter', () => {
    it('resolves a nested path and derives breadcrumb, prev/next and related', async () => {
      const ch = await svc.chapter('ai', ['found', 'models', 'learn']);
      if (ch.unavailable) throw new Error('unexpected unavailable');
      expect(ch).toMatchObject({
        id: 'c1',
        path: 'found/models/learn',
        title: 'Title learn',
        level: 'beginner',
        readingMinutes: 5,
        revision: 4,
        meaningfulRevision: 4,
        lastUpdatedAt: daysAgo(2).toISOString(),
        whatChanged: 'what changed in c1',
        inShort: 'In short',
        bodyMd: '# Body',
        prev: null,
        next: { id: 'c2', title: 'Title prompt', path: 'found/models/prompt' },
      });
      expect(ch.breadcrumb.map((b) => b.path)).toEqual([
        'found',
        'found/models',
      ]);
      // hidden, hidden-ancestor, unknown, duplicate and the node itself are dropped; order kept.
      expect(ch.related.map((r) => r.id)).toEqual(['c2', 'c5']);
      expect(ch.takeaways).toEqual(['One', 'Two']);
      expect(ch.glossary).toEqual([{ term: 'T', definition: 'D' }]);
      expect(ch.redirectedFrom).toBeUndefined();
    });

    it('prev/next run across sections and skip hidden chapters', async () => {
      const mid = await svc.chapter('ai', 'found/basics');
      if (mid.unavailable) throw new Error('x');
      expect([mid.prev?.id, mid.next?.id]).toEqual(['c2', 'c4']);
      const last = await svc.chapter('ai', 'build/ship');
      if (last.unavailable) throw new Error('x');
      expect([last.prev?.id, last.next]).toEqual(['c4', null]);
    });

    it('a hidden chapter is unavailable and names its nearest visible parent', async () => {
      expect(await svc.chapter('ai', 'build/archived')).toEqual({
        unavailable: true,
        parent: { id: 's2', title: 'Title build', path: 'build' },
      });
    });

    it('a hidden chapter in a section with nothing else visible has no parent', async () => {
      expect(await svc.chapter('ai', 'tools/lonely')).toEqual({
        unavailable: true,
        parent: null,
      });
    });

    it('a chapter under a hidden section is unavailable, not served', async () => {
      const result = await svc.chapter('ai', 'secret/under');
      expect(result).toEqual({ unavailable: true, parent: null });
      expect(store.chapterBody).not.toHaveBeenCalled();
    });

    it('an old path returns the target with redirectedFrom', async () => {
      store.redirects.set('found/old-learn', { nodeId: 'c1', reason: 'moved' });
      const ch = await svc.chapter('ai', ['found', 'old-learn']);
      expect(ch).toMatchObject({
        id: 'c1',
        path: 'found/models/learn',
        redirectedFrom: { fromPath: 'found/old-learn', reason: 'moved' },
      });
    });

    it('a redirect onto a hidden chapter is unavailable', async () => {
      store.redirects.set('old/x', { nodeId: 'cHidden', reason: 'merged' });
      expect(await svc.chapter('ai', 'old/x')).toMatchObject({
        unavailable: true,
      });
    });

    it('a redirect onto a section (a removed chapter) sends the reader to that section', async () => {
      store.redirects.set('old/gone', { nodeId: 's2', reason: 'removed' });
      expect(await svc.chapter('ai', 'old/gone')).toEqual({
        unavailable: true,
        parent: { id: 's2', title: 'Title build', path: 'build' },
      });
    });

    it('a redirect to a node that is not in the published version is a 404', async () => {
      store.redirects.set('old/z', {
        nodeId: 'not-in-version',
        reason: 'moved',
      });
      expect(await status(svc.chapter('ai', 'old/z'))).toBe(404);
    });

    it.each([
      ['nope/nothing'],
      ['found'],
      ['found/models'],
      [''],
      ['a/'.repeat(30)],
    ])('unknown or non-chapter path %j is a 404', async (path) => {
      expect(await status(svc.chapter('ai', path))).toBe(404);
    });

    it('matches a path case-insensitively', async () => {
      const ch = await svc.chapter('ai', ['Found', 'BASICS']);
      expect(ch).toMatchObject({ id: 'c3' });
    });

    it('falls back to the shown revision when there is no meaningful one', async () => {
      store.metas.set(
        'c1',
        meta('c1', {
          revision: 2,
          meaningfulRevision: null,
          meaningfulAt: null,
          meaningfulWhatChanged: null,
        }),
      );
      const ch = await svc.chapter('ai', 'found/models/learn');
      expect(ch).toMatchObject({
        meaningfulRevision: 2,
        lastUpdatedAt: daysAgo(1).toISOString(),
        whatChanged: null,
      });
    });
  });

  describe('search', () => {
    const hit = (id: string, headline: string) => ({
      chapterVersionId: `cv-${id}`,
      nodeId: id,
      headline,
    });

    it('rejects a short or missing query with 400 and a long one too', async () => {
      expect(await status(svc.search('ai', 'a', undefined))).toBe(400);
      expect(await status(svc.search('ai', ' a ', undefined))).toBe(400);
      expect(await status(svc.search('ai', undefined, undefined))).toBe(400);
      expect(await status(svc.search('ai', ['ab', 'cd'], undefined))).toBe(400);
      expect(await status(svc.search('ai', 'x'.repeat(130), undefined))).toBe(
        400,
      );
      expect(store.search).not.toHaveBeenCalled();
    });

    it('limit defaults to 20 and clamps to 1..50', async () => {
      const limitOf = async (raw: unknown) => {
        store.search.mockClear();
        await svc.search('ai', 'models', raw);
        return (store.search.mock.calls[0] as unknown[])[2];
      };
      expect(await limitOf(undefined)).toBe(20);
      expect(await limitOf('abc')).toBe(20);
      expect(await limitOf('5')).toBe(5);
      expect(await limitOf('0')).toBe(1);
      expect(await limitOf('500')).toBe(50);
    });

    it('searches only visible published chapters, with a prefix tsquery', async () => {
      await svc.search('ai', 'how models lear', '5');
      const [ids, tsQuery] = store.search.mock.calls[0] as unknown as [
        string[],
        string,
      ];
      expect(ids.sort()).toEqual(['cv-c1', 'cv-c2', 'cv-c3', 'cv-c4', 'cv-c5']);
      expect(tsQuery).toBe('how & models & lear:*');
    });

    it('returns nothing without calling the database when nothing is searchable', async () => {
      expect(await svc.search('ai', '!!', undefined)).toEqual({ results: [] });
      expect(store.search).not.toHaveBeenCalled();
    });

    it('builds the hit with ancestor titles and keeps the database order', async () => {
      store.searchRows = [hit('c5', 'a \u0002b\u0003'), hit('c1', 'c')];
      const { results } = await svc.search('ai', 'models', undefined);
      expect(results.map((r) => r.id)).toEqual(['c5', 'c1']);
      expect(results[1]).toEqual({
        id: 'c1',
        title: 'Title learn',
        path: 'found/models/learn',
        breadcrumb: ['Title found', 'Title models'],
        snippet: 'c',
      });
    });

    it('never lets markup through: the only tags are <mark> and </mark>', async () => {
      store.searchRows = [
        hit(
          'c1',
          `<script>alert(1)</script> \u0002hit\u0003 <img src=x onerror=alert(2)> <mark>fake</mark> "q" & 'r'`,
        ),
        hit('c2', `</mark><b>bold</b>\u0003 \u0002open`),
      ];
      const { results } = await svc.search('ai', 'models', undefined);
      for (const r of results) {
        expect(r.snippet.match(/<[^>]*>/g) ?? []).toEqual(
          expect.arrayContaining(['<mark>']),
        );
        expect(
          (r.snippet.match(/<[^>]*>/g) ?? []).every(
            (t) => t === '<mark>' || t === '</mark>',
          ),
        ).toBe(true);
        expect(r.snippet).not.toMatch(/<script|<img|<b>/);
      }
      expect(results[0].snippet).toContain('<mark>hit</mark>');
      expect(results[0].snippet).toContain('&lt;script&gt;');
    });

    it('drops a hit whose chapter is not visible (defence in depth)', async () => {
      store.searchRows = [hit('cHidden', 'x'), hit('c1', 'y')];
      expect(
        (await svc.search('ai', 'models', undefined)).results.map((r) => r.id),
      ).toEqual(['c1']);
    });
  });

  describe('sitemap', () => {
    it('lists visible chapters and sections with lastModified from the shown revision', async () => {
      const sm = await svc.sitemap('ai');
      expect(sm.entries.map((e) => e.path)).toEqual([
        'found',
        'found/models',
        'found/models/learn',
        'found/models/prompt',
        'found/basics',
        'build',
        'build/eval',
        'build/ship',
      ]);
      expect(
        sm.entries.every((e) => e.lastModified === daysAgo(1).toISOString()),
      ).toBe(true);
    });

    it('a section is as new as its newest visible chapter', async () => {
      store.metas.set('c4', meta('c4', { writtenAt: daysAgo(0.5) }));
      const sm = await svc.sitemap('ai');
      const by = Object.fromEntries(
        sm.entries.map((e) => [e.path, e.lastModified]),
      );
      expect(by['build']).toBe(daysAgo(0.5).toISOString());
      expect(by['found']).toBe(daysAgo(1).toISOString());
    });
  });

  describe('feedback', () => {
    const base = {
      chapterId: 'c1',
      revision: 3,
      kind: HandbookFeedbackKind.UNCLEAR,
    };

    it('stores exactly five fields: no user id, no address, nothing from the request', async () => {
      await svc.submitFeedback('ai', {
        ...base,
        text: '  hello  ',
        ip: '1.2.3.4',
        userId: 9,
      } as never);
      expect(store.insertFeedback).toHaveBeenCalledTimes(1);
      const arg = (
        store.insertFeedback.mock.calls[0] as unknown[]
      )[0] as Record<string, unknown>;
      expect(Object.keys(arg).sort()).toEqual([
        'handbookId',
        'kind',
        'nodeId',
        'revision',
        'status',
        'text',
      ]);
      expect(arg).toEqual({
        handbookId: 'book-1',
        nodeId: 'c1',
        revision: 3,
        kind: 'unclear',
        text: 'hello',
        status: HandbookFeedbackStatus.NEW,
      });
    });

    it('a thumbs-up is born resolved so it never shows as an unread flag', async () => {
      await svc.submitFeedback('ai', {
        ...base,
        kind: HandbookFeedbackKind.HELPFUL,
      });
      expect(store.insertFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          status: HandbookFeedbackStatus.RESOLVED,
          text: null,
        }),
      );
    });

    it('cleans the text and stores empty text as null', async () => {
      await svc.submitFeedback('ai', { ...base, text: ' a\u0000b‮ ' });
      await svc.submitFeedback('ai', { ...base, text: '   ' });
      const calls = store.insertFeedback.mock.calls as unknown as [
        { text: string | null },
      ][];
      expect(calls[0][0].text).toBe('ab');
      expect(calls[1][0].text).toBeNull();
    });

    it('accepts 500 characters and refuses 501, without echoing the text', async () => {
      await svc.submitFeedback('ai', { ...base, text: '😀'.repeat(500) });
      expect(store.insertFeedback).toHaveBeenCalledTimes(1);
      const long = 'private-detail '.repeat(40);
      let message = '';
      try {
        await svc.submitFeedback('ai', { ...base, text: long });
      } catch (e) {
        expect((e as HttpException).getStatus()).toBe(400);
        message = (e as Error).message;
      }
      expect(message).not.toContain('private-detail');
      expect(store.insertFeedback).toHaveBeenCalledTimes(1);
    });

    it('refuses a hidden, non-chapter, hidden-ancestor or unknown chapter with 404', async () => {
      for (const chapterId of ['cHidden', 's1', 'cUnder', 'ghost']) {
        expect(
          await status(svc.submitFeedback('ai', { ...base, chapterId })),
        ).toBe(404);
      }
      expect(store.insertFeedback).not.toHaveBeenCalled();
    });

    it('refuses a revision the book never showed with 400', async () => {
      expect(
        await status(svc.submitFeedback('ai', { ...base, revision: 0 })),
      ).toBe(400);
      expect(
        await status(svc.submitFeedback('ai', { ...base, revision: 5 })),
      ).toBe(400);
      expect(store.insertFeedback).not.toHaveBeenCalled();
    });

    it('never logs: nothing is written to the console', async () => {
      const spies = (['log', 'error', 'warn', 'info', 'debug'] as const).map(
        (m) => jest.spyOn(console, m).mockImplementation(() => undefined),
      );
      await svc.submitFeedback('ai', { ...base, text: 'my phone is 555-0100' });
      await status(
        svc.submitFeedback('ai', { ...base, text: 'x'.repeat(600) }),
      );
      spies.forEach((s) => {
        expect(s).not.toHaveBeenCalled();
        s.mockRestore();
      });
    });
  });

  describe('leak test: public DTOs are allow-listed', () => {
    // The fake rows carry every admin-only fact the real tables hold, as extra properties a lazy
    // `SELECT *` or spread would have copied. None may surface, by key or by value.
    beforeEach(() => {
      const poison = {
        noteIds: [SECRET.noteId],
        note_ids: [SECRET.noteId],
        sourceId: SECRET.sourceId,
        label: SECRET.label,
        alias: SECRET.alias,
        brief: SECRET.brief,
        inputHash: SECRET.hash,
        createdInRun: SECRET.runId,
        costUsd: '4.21',
        keyPoints: [SECRET.keyPoint],
        prerequisiteIds: ['c1'],
        briefEmbedding: Buffer.from('x'),
        embedding: [0.1],
      };
      store.rows = store.rows.map((r) => ({ ...r, ...poison }));
      store.book = { ...store.book!, ...poison } as PublicBookRow;
      store.version = { ...store.version!, ...poison } as never;
      for (const [id, m] of store.metas)
        store.metas.set(id, { ...m, ...poison } as never);
      const body = store.chapterBody.getMockImplementation()!;
      store.chapterBody.mockImplementation(async (id: string) => {
        const b = await body(id);
        return b && ({ ...b, ...poison } as never);
      });
      store.searchRows = [
        {
          chapterVersionId: 'cv-c1',
          nodeId: 'c1',
          headline: 'a \u0002b\u0003',
          ...poison,
        } as never,
      ];
      store.redirects.set('old/learn', {
        nodeId: 'c1',
        reason: 'moved',
        ...poison,
      } as never);
    });

    const ALLOWED = {
      frontDoor: [
        'aboutText',
        'publishedAt',
        'sections',
        'slug',
        'startPath',
        'tagline',
        'title',
        'version',
        'whatsNew',
      ],
      startPath: ['id', 'path', 'readingMinutes', 'title'],
      section: ['chapterCount', 'id', 'path', 'title'],
      whatsNew: ['at', 'chapterId', 'kind', 'path', 'title', 'whatChanged'],
      tree: ['newWindowDays', 'nodes', 'publishedAt', 'version'],
      sectionNode: [
        'id',
        'level',
        'parentId',
        'path',
        'position',
        'slug',
        'title',
        'type',
      ],
      chapterNode: [
        'firstPublishedAt',
        'id',
        'lastUpdatedAt',
        'level',
        'meaningfulRevision',
        'parentId',
        'path',
        'position',
        'readingMinutes',
        'revision',
        'slug',
        'title',
        'type',
        'whatChanged',
      ],
      chapter: [
        'bodyMd',
        'breadcrumb',
        'glossary',
        'id',
        'inShort',
        'lastUpdatedAt',
        'level',
        'meaningfulRevision',
        'next',
        'path',
        'prev',
        'readingMinutes',
        'redirectedFrom',
        'related',
        'revision',
        'takeaways',
        'title',
        'whatChanged',
      ],
      ref: ['id', 'path', 'title'],
      unavailable: ['parent', 'unavailable'],
      hit: ['breadcrumb', 'id', 'path', 'snippet', 'title'],
      sitemapEntry: ['lastModified', 'path'],
    };
    const keys = (o: object) => Object.keys(o).sort();

    it('every public response has exactly the allow-listed keys, and no admin-only value', async () => {
      const fd = await svc.frontDoor('ai');
      const treeResult = await svc.tree('ai');
      if (treeResult.notModified) throw new Error('x');
      const tree = treeResult.body;
      const chapter = await svc.chapter('ai', 'old/learn');
      const unavailable = await svc.chapter('ai', 'build/archived');
      const search = await svc.search('ai', 'models', undefined);
      const sitemap = await svc.sitemap('ai');

      expect(keys(fd)).toEqual(ALLOWED.frontDoor);
      fd.startPath.forEach((r) => expect(keys(r)).toEqual(ALLOWED.startPath));
      fd.sections.forEach((r) => expect(keys(r)).toEqual(ALLOWED.section));
      expect(fd.whatsNew.length).toBeGreaterThan(0);
      fd.whatsNew.forEach((r) => expect(keys(r)).toEqual(ALLOWED.whatsNew));

      expect(keys(tree)).toEqual(ALLOWED.tree);
      tree.nodes.forEach((n) =>
        expect(keys(n)).toEqual(
          n.type === 'chapter' ? ALLOWED.chapterNode : ALLOWED.sectionNode,
        ),
      );

      expect(keys(chapter)).toEqual(ALLOWED.chapter);
      const ch = chapter as Exclude<typeof chapter, { unavailable: true }>;
      [...ch.breadcrumb, ...ch.related, ch.next!].forEach((r) =>
        expect(keys(r)).toEqual(ALLOWED.ref),
      );
      expect(keys(ch.redirectedFrom!)).toEqual(['fromPath', 'reason']);
      expect(keys(unavailable)).toEqual(ALLOWED.unavailable);
      expect(keys((unavailable as { parent: object }).parent)).toEqual(
        ALLOWED.ref,
      );

      search.results.forEach((h) => expect(keys(h)).toEqual(ALLOWED.hit));
      sitemap.entries.forEach((e) =>
        expect(keys(e)).toEqual(ALLOWED.sitemapEntry),
      );

      const everything = JSON.stringify({
        fd,
        tree,
        chapter,
        unavailable,
        search,
        sitemap,
      });
      for (const [name, secret] of Object.entries(SECRET)) {
        expect({ name, leaked: everything.includes(secret) }).toEqual({
          name,
          leaked: false,
        });
      }
      expect(everything).not.toMatch(
        /"hidden"|"brief"|"alias"|"label"|"noteIds"|"sourceId"|"inputHash"|"costUsd"|"runId"/,
      );
    });
  });
});
