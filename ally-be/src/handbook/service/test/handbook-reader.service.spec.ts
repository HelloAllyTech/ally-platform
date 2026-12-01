import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import {
  READER_BOOKMARKS_PER_BOOK_MAX,
  READER_NOTES_PER_BOOK_MAX,
  READER_NOTES_PER_CHAPTER_MAX,
} from '../../constants/handbook-reader.constants';
import {
  HandbookReaderNoteKind,
  HandbookReaderNoteStatus,
} from '../../enum/handbook.enum';
import { ReaderNoteView } from '../../type/handbook-reader.types';
import { SnapshotRow } from '../../util/handbook-public.util';
import { ProgressValue } from '../../util/handbook-reader.util';
import { HandbookPublicStoreService } from '../handbook-public-store.service';
import {
  HandbookReaderStoreService,
  NotePatch,
  StoredReaderState,
} from '../handbook-reader-store.service';
import { HandbookReaderService } from '../handbook-reader.service';

/**
 * The reader-sync rules over an in-memory store that, like the real one, keys every row by user
 * (and a note by book). The SQL itself, including that no statement can reach another user's row,
 * is covered by handbook-reader-store.service.spec.ts and against a real Postgres.
 */

const BOOK = 'b0000000-0000-4000-8000-000000000001';
const OTHER_BOOK = 'b0000000-0000-4000-8000-000000000002';
const id = (n: number) =>
  `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = id(1);
const C1 = id(2);
const C2 = id(3);
const HIDDEN = id(4);
const A = 101;
const B = 202;

const row = (
  nodeId: string,
  parentId: string | null,
  type: string,
  slug: string,
  position: number,
  hidden = false,
): SnapshotRow => ({
  id: nodeId,
  parentId,
  type,
  slug,
  title: `Title ${slug}`,
  position,
  level: 'beginner',
  chapterVersionId: type === 'chapter' ? `cv-${nodeId}` : null,
  hidden,
});

/** A stored note without its owner and book, as the real store returns it. */
const view = (
  n: ReaderNoteView & { u: number; b: string },
): ReaderNoteView => ({
  id: n.id,
  chapterId: n.chapterId,
  revision: n.revision,
  kind: n.kind,
  status: n.status,
  anchor: n.anchor,
  body: n.body,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

class FakeStore {
  db = { tag: 'db' };
  revisions = new Map<string, number>([
    [C1, 3],
    [C2, 1],
    [HIDDEN, 1],
  ]);
  states = new Map<string, StoredReaderState>();
  progress = new Map<string, ProgressValue>();
  bookmarks: { u: number; n: string; at: number }[] = [];
  notes: (ReaderNoteView & { u: number; b: string })[] = [];
  private seq = 0;
  calls: { method: string; userId: unknown }[] = [];

  private seen(method: string, userId: unknown) {
    this.calls.push({ method, userId });
  }

  transaction<T>(userId: number, _b: string, fn: (db: unknown) => Promise<T>) {
    this.seen('transaction', userId);
    return fn(this.db);
  }
  async publishedRevisions() {
    return this.revisions;
  }
  async getState(_db: unknown, u: number, b: string) {
    this.seen('getState', u);
    return this.states.get(`${u}:${b}`) ?? null;
  }
  async upsertState(_db: unknown, u: number, b: string, s: StoredReaderState) {
    this.seen('upsertState', u);
    this.states.set(`${u}:${b}`, s);
  }
  async getProgress(_db: unknown, u: number, nodeIds: string[]) {
    this.seen('getProgress', u);
    return new Map(
      nodeIds.flatMap((n) => {
        const p = this.progress.get(`${u}:${n}`);
        return p ? [[n, p] as const] : [];
      }),
    );
  }
  async upsertProgress(
    _db: unknown,
    u: number,
    rows: { nodeId: string; value: ProgressValue }[],
  ) {
    this.seen('upsertProgress', u);
    for (const r of rows) this.progress.set(`${u}:${r.nodeId}`, r.value);
  }
  async getBookmarks(_db: unknown, u: number, nodeIds: string[]) {
    this.seen('getBookmarks', u);
    return this.bookmarks
      .filter((b) => b.u === u && nodeIds.includes(b.n))
      .sort((x, y) => x.at - y.at)
      .map((b) => b.n);
  }
  async countBookmarks(_db: unknown, u: number) {
    this.seen('countBookmarks', u);
    return this.bookmarks.filter((b) => b.u === u).length;
  }
  async insertBookmarks(_db: unknown, u: number, nodeIds: string[]) {
    this.seen('insertBookmarks', u);
    for (const n of nodeIds) {
      if (!this.bookmarks.some((b) => b.u === u && b.n === n)) {
        this.bookmarks.push({ u, n, at: this.seq++ });
      }
    }
  }
  async deleteBookmark(_db: unknown, u: number, n: string) {
    this.seen('deleteBookmark', u);
    this.bookmarks = this.bookmarks.filter((b) => !(b.u === u && b.n === n));
  }
  async listNotes(_db: unknown, u: number, b: string, nodeIds: string[]) {
    this.seen('listNotes', u);
    return this.notes
      .filter((n) => n.u === u && n.b === b && nodeIds.includes(n.chapterId))
      .map(view);
  }
  async getNote(_db: unknown, u: number, b: string, noteId: string) {
    this.seen('getNote', u);
    const n = this.notes.find((x) => x.id === noteId && x.u === u && x.b === b);
    if (!n) return null;
    return view(n);
  }
  async countNotes(_db: unknown, u: number, b: string, nodeId: string) {
    this.seen('countNotes', u);
    const mine = this.notes.filter((n) => n.u === u && n.b === b);
    return {
      book: mine.length,
      chapter: mine.filter((n) => n.chapterId === nodeId).length,
    };
  }
  async insertNote(
    _db: unknown,
    i: {
      userId: number;
      handbookId: string;
      nodeId: string;
      revision: number;
      kind: HandbookReaderNoteKind;
      anchor: { exact: string; prefix: string; suffix: string };
      body: string | null;
    },
  ) {
    this.seen('insertNote', i.userId);
    const n = {
      u: i.userId,
      b: i.handbookId,
      id: `d0000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`,
      chapterId: i.nodeId,
      revision: i.revision,
      kind: i.kind,
      status: HandbookReaderNoteStatus.OK,
      anchor: i.anchor,
      body: i.body,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    this.notes.push(n);
    return view(n);
  }
  async updateNote(
    _db: unknown,
    u: number,
    b: string,
    noteId: string,
    patch: NotePatch,
  ) {
    this.seen('updateNote', u);
    const n = this.notes.find((x) => x.id === noteId && x.u === u && x.b === b);
    if (!n) return null;
    if (patch.body) {
      n.body = patch.body.value;
      n.kind = n.body
        ? HandbookReaderNoteKind.NOTE
        : HandbookReaderNoteKind.HIGHLIGHT;
    }
    if (patch.status) n.status = patch.status;
    if (patch.revision) n.revision = Math.max(n.revision, patch.revision);
    if (patch.anchor) n.anchor = patch.anchor;
    return view(n);
  }
  async deleteNote(_db: unknown, u: number, b: string, noteId: string) {
    this.seen('deleteNote', u);
    const before = this.notes.length;
    this.notes = this.notes.filter(
      (x) => !(x.id === noteId && x.u === u && x.b === b),
    );
    return this.notes.length < before;
  }
}

describe('HandbookReaderService', () => {
  let store: FakeStore;
  let visibility: string;
  let hiddenNodes: Set<string>;
  let hasVersion: boolean;
  let svc: HandbookReaderService;

  const publicStore = {
    findBook: async (slug: string) =>
      slug === 'ai'
        ? {
            id: BOOK,
            slug,
            visibility,
            title: 't',
            tagline: '',
            aboutText: '',
            startPathNodeIds: [],
            newWindowDays: 30,
          }
        : null,
    publishedVersion: async () =>
      hasVersion ? { id: 'v1', number: 1, publishedAt: new Date() } : null,
    snapshotRows: async (): Promise<SnapshotRow[]> => [
      row(S1, null, 'section', 'sec', 0),
      row(C1, S1, 'chapter', 'one', 0),
      row(C2, S1, 'chapter', 'two', 1),
      row(HIDDEN, S1, 'chapter', 'three', 2, hiddenNodes.has(HIDDEN)),
    ],
  };

  beforeEach(() => {
    store = new FakeStore();
    visibility = 'live';
    hasVersion = true;
    hiddenNodes = new Set([HIDDEN]);
    svc = new HandbookReaderService(
      publicStore as unknown as HandbookPublicStoreService,
      store as unknown as HandbookReaderStoreService,
    );
  });

  const status = async (p: Promise<unknown>): Promise<number> => {
    try {
      await p;
      return 200;
    } catch (e) {
      return (e as HttpException).getStatus();
    }
  };
  const anchor = { exact: 'a passage', prefix: 'before ', suffix: ' after' };
  const newNote = (over: Record<string, unknown> = {}) =>
    ({
      chapterId: C1,
      revision: 3,
      kind: HandbookReaderNoteKind.NOTE,
      anchor,
      body: 'my words',
      ...over,
    }) as never;
  const T = '2026-11-30T10:00:00.000Z';

  describe('dark until the book is live', () => {
    const calls: [string, (s: HandbookReaderService) => Promise<unknown>][] = [
      ['getState', (s) => s.getState('ai', A)],
      ['syncState', (s) => s.syncState('ai', A, {})],
      ['addBookmark', (s) => s.addBookmark('ai', A, C1)],
      ['removeBookmark', (s) => s.removeBookmark('ai', A, C1)],
      ['listNotes', (s) => s.listNotes('ai', A)],
      ['createNote', (s) => s.createNote('ai', A, newNote())],
      ['updateNote', (s) => s.updateNote('ai', A, id(9), { body: 'x' })],
      ['deleteNote', (s) => s.deleteNote('ai', A, id(9))],
    ];

    it.each(calls)(
      '%s answers 404 while the book is hidden',
      async (_n, fn) => {
        visibility = 'hidden';
        expect(await status(fn(svc))).toBe(404);
      },
    );

    it.each(calls)(
      '%s answers 404 with no published version',
      async (_n, fn) => {
        hasVersion = false;
        expect(await status(fn(svc))).toBe(404);
      },
    );

    it.each(calls)('%s answers 404 for an unknown book', async (_n, fn) => {
      const other = {
        ...publicStore,
        findBook: async () => null,
      } as unknown as HandbookPublicStoreService;
      const s = new HandbookReaderService(
        other,
        store as unknown as HandbookReaderStoreService,
      );
      expect(await status(fn(s))).toBe(404);
    });

    it('writes nothing while hidden', async () => {
      visibility = 'hidden';
      await status(svc.syncState('ai', A, { bookmarks: [C1] }));
      await status(svc.createNote('ai', A, newNote()));
      expect(store.bookmarks).toEqual([]);
      expect(store.notes).toEqual([]);
      expect(store.states.size).toBe(0);
    });
  });

  describe('state', () => {
    it('is empty for a reader who has synced nothing', async () => {
      expect(await svc.getState('ai', A)).toEqual({
        prefs: {},
        progress: {},
        bookmarks: [],
      });
    });

    it('stores a first upload and answers with the merged state', async () => {
      const out = await svc.syncState('ai', A, {
        firstSync: true,
        prefs: { theme: 'dark', size: 20 },
        prefsUpdatedAt: T,
        progress: { [C1]: { readRevision: 2, readAt: T } },
        bookmarks: [C2],
        last: { chapterId: C1, at: T },
      });
      expect(out).toEqual({
        prefs: { theme: 'dark', size: 20 },
        progress: { [C1]: { readRevision: 2, readAt: T } },
        bookmarks: [C2],
        last: { chapterId: C1, at: T },
      });
      expect(await svc.getState('ai', A)).toEqual(out);
    });

    it('ignores unknown, hidden and non-chapter ids without a word', async () => {
      const out = await svc.syncState('ai', A, {
        progress: {
          [id(50)]: { readRevision: 1, readAt: T },
          [HIDDEN]: { readRevision: 1, readAt: T },
          [S1]: { readRevision: 1, readAt: T },
          [C2]: { readRevision: 1, readAt: T },
        },
        bookmarks: [id(50), HIDDEN, S1, C1],
        last: { chapterId: id(50), at: T },
      });
      expect(Object.keys(out.progress)).toEqual([C2]);
      expect(out.bookmarks).toEqual([C1]);
      expect(out.last).toBeUndefined();
    });

    it('never lets a reader be ahead of the published revision', async () => {
      const out = await svc.syncState('ai', A, {
        progress: { [C1]: { readRevision: 99, readAt: T } },
      });
      expect(out.progress[C1].readRevision).toBe(3);
    });

    it('last write wins per chapter, and an older write is ignored', async () => {
      await svc.syncState('ai', A, {
        progress: { [C1]: { readRevision: 2, readAt: '2026-11-10T00:00:00Z' } },
      });
      let out = await svc.syncState('ai', A, {
        progress: { [C1]: { readRevision: 3, readAt: '2026-11-09T00:00:00Z' } },
      });
      expect(out.progress[C1]).toEqual({
        readRevision: 2,
        readAt: '2026-11-10T00:00:00.000Z',
      });
      out = await svc.syncState('ai', A, {
        progress: { [C1]: { readRevision: 0, readAt: '2026-11-11T00:00:00Z' } },
      });
      expect(out.progress[C1].readRevision).toBe(0);
    });

    it('the first-sign-in merge takes the highest revision and keeps the account settings', async () => {
      await svc.syncState('ai', A, {
        prefs: { theme: 'dark' },
        prefsUpdatedAt: '2026-11-01T00:00:00Z',
        progress: { [C1]: { readRevision: 3, readAt: '2026-11-10T00:00:00Z' } },
        bookmarks: [C1],
      });
      const out = await svc.syncState('ai', A, {
        firstSync: true,
        prefs: { theme: 'light', font: 'sans' },
        progress: {
          [C1]: { readRevision: 1, readAt: '2026-11-20T00:00:00Z' },
          [C2]: { readRevision: 1, readAt: '2026-11-20T00:00:00Z' },
        },
        bookmarks: [C2],
      });
      expect(out.prefs).toEqual({ theme: 'dark', font: 'sans' });
      expect(out.progress[C1].readRevision).toBe(3);
      expect(out.progress[C2].readRevision).toBe(1);
      expect(out.bookmarks).toEqual([C1, C2]);
    });

    it('settings: an older set never overwrites a newer one', async () => {
      await svc.syncState('ai', A, {
        prefs: { size: 22 },
        prefsUpdatedAt: '2026-11-10T00:00:00Z',
      });
      const out = await svc.syncState('ai', A, {
        prefs: { size: 16 },
        prefsUpdatedAt: '2026-11-09T00:00:00Z',
      });
      expect(out.prefs.size).toBe(22);
    });

    it('the newest "last chapter" wins', async () => {
      await svc.syncState('ai', A, {
        last: { chapterId: C1, at: '2026-11-10T00:00:00Z' },
      });
      const out = await svc.syncState('ai', A, {
        last: { chapterId: C2, at: '2026-11-09T00:00:00Z' },
      });
      expect(out.last?.chapterId).toBe(C1);
    });

    it('a sync only ever adds bookmarks: it never removes one', async () => {
      await svc.syncState('ai', A, { bookmarks: [C1, C2] });
      const out = await svc.syncState('ai', A, { bookmarks: [] });
      expect(out.bookmarks).toEqual([C1, C2]);
      const again = await svc.syncState('ai', A, { bookmarks: [C1] });
      expect(again.bookmarks).toEqual([C1, C2]);
    });

    it('keeps progress for a chapter that is hidden and brings it back when it returns', async () => {
      hiddenNodes.clear();
      await svc.syncState('ai', A, {
        progress: { [HIDDEN]: { readRevision: 1, readAt: T } },
        bookmarks: [HIDDEN],
      });
      hiddenNodes.add(HIDDEN);
      expect(await svc.getState('ai', A)).toEqual({
        prefs: {},
        progress: {},
        bookmarks: [],
      });
      hiddenNodes.clear();
      const back = await svc.getState('ai', A);
      expect(back.progress[HIDDEN].readRevision).toBe(1);
      expect(back.bookmarks).toEqual([HIDDEN]);
    });

    it('stops adding bookmarks at the cap, silently', async () => {
      for (let i = 0; i < READER_BOOKMARKS_PER_BOOK_MAX; i++) {
        store.bookmarks.push({ u: A, n: id(1000 + i), at: i });
      }
      const out = await svc.syncState('ai', A, { bookmarks: [C1] });
      expect(out.bookmarks).toEqual([]);
      expect(store.bookmarks).toHaveLength(READER_BOOKMARKS_PER_BOOK_MAX);
    });

    it('validates strictly and writes nothing when the upload is malformed', async () => {
      await expect(
        svc.syncState('ai', A, {
          prefs: { theme: 'dark' },
          progress: { [C1]: { readRevision: -1, readAt: T } },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(store.states.size).toBe(0);
      expect(store.progress.size).toBe(0);
    });
  });

  describe('bookmarks', () => {
    it('adds idempotently and removes idempotently', async () => {
      await svc.addBookmark('ai', A, C1);
      await svc.addBookmark('ai', A, C1.toUpperCase());
      expect(store.bookmarks).toHaveLength(1);
      await svc.removeBookmark('ai', A, C1);
      await svc.removeBookmark('ai', A, C1);
      expect(store.bookmarks).toHaveLength(0);
    });

    it('404s a chapter that is hidden, a section or unknown', async () => {
      for (const target of [HIDDEN, S1, id(77)]) {
        expect(await status(svc.addBookmark('ai', A, target))).toBe(404);
      }
    });

    it('lets a reader remove a bookmark on a chapter that has since been hidden', async () => {
      store.bookmarks.push({ u: A, n: HIDDEN, at: 0 });
      await svc.removeBookmark('ai', A, HIDDEN);
      expect(store.bookmarks).toHaveLength(0);
    });

    it('answers 409 with a code at the cap, but still accepts one already saved', async () => {
      for (let i = 0; i < READER_BOOKMARKS_PER_BOOK_MAX - 1; i++) {
        store.bookmarks.push({ u: A, n: id(1000 + i), at: i });
      }
      await svc.addBookmark('ai', A, C1); // the last free place
      await svc.addBookmark('ai', A, C1); // already saved: fine
      const err = await svc.addBookmark('ai', A, C2).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse()).toMatchObject({ code: 'bookmark_limit' });
    });

    it("one reader's bookmarks never appear for another", async () => {
      await svc.addBookmark('ai', A, C1);
      expect((await svc.getState('ai', B)).bookmarks).toEqual([]);
      await svc.removeBookmark('ai', B, C1);
      expect((await svc.getState('ai', A)).bookmarks).toEqual([C1]);
    });
  });

  describe('notes', () => {
    it('saves a note and a plain highlight', async () => {
      const note = await svc.createNote('ai', A, newNote());
      expect(note).toMatchObject({
        chapterId: C1,
        revision: 3,
        kind: 'note',
        status: 'ok',
        anchor,
        body: 'my words',
      });
      const hl = await svc.createNote(
        'ai',
        A,
        newNote({ kind: 'highlight', body: undefined }),
      );
      expect(hl).toMatchObject({ kind: 'highlight', body: null });
      expect((await svc.listNotes('ai', A, C1)).notes).toHaveLength(2);
    });

    it.each([
      ['a highlight that carries text', { kind: 'highlight', body: 'x' }],
      ['a note with no text', { kind: 'note', body: undefined }],
      ['a note with blank text', { kind: 'note', body: '   ' }],
      ['an empty quote', { anchor: { exact: '' } }],
      ['a quote over 300', { anchor: { exact: 'a'.repeat(301) } }],
      ['text over 2,000', { body: 'a'.repeat(2001) }],
      ['a revision ahead of the published one', { revision: 4 }],
      ['a revision on a chapter with none', { chapterId: C2, revision: 2 }],
    ])('refuses %s with 400', async (_n, over) => {
      expect(await status(svc.createNote('ai', A, newNote(over)))).toBe(400);
      expect(store.notes).toEqual([]);
    });

    it('404s a note on a hidden chapter, a section or an unknown id', async () => {
      for (const chapterId of [HIDDEN, S1, id(88)]) {
        expect(
          await status(svc.createNote('ai', A, newNote({ chapterId }))),
        ).toBe(404);
      }
    });

    it('lets a note be older than the published revision', async () => {
      const n = await svc.createNote('ai', A, newNote({ revision: 1 }));
      expect(n.revision).toBe(1);
    });

    it('caps notes per chapter and per book with a 409 and a code', async () => {
      for (let i = 0; i < READER_NOTES_PER_CHAPTER_MAX; i++) {
        await svc.createNote('ai', A, newNote());
      }
      const err = await svc.createNote('ai', A, newNote()).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse()).toMatchObject({ code: 'note_limit' });
      // Another chapter still has room, another reader is unaffected.
      await svc.createNote('ai', A, newNote({ chapterId: C2, revision: 1 }));
      await svc.createNote('ai', B, newNote());

      for (let i = 0; i < READER_NOTES_PER_BOOK_MAX; i++) {
        store.notes.push({
          u: 303,
          b: BOOK,
          id: `e0000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          chapterId: id(500 + (i % 50)),
          revision: 1,
          kind: HandbookReaderNoteKind.HIGHLIGHT,
          status: HandbookReaderNoteStatus.OK,
          anchor,
          body: null,
          createdAt: T,
          updatedAt: T,
        });
      }
      expect(await status(svc.createNote('ai', 303, newNote()))).toBe(409);
    });

    it('lists one chapter or the whole book, never a hidden chapter', async () => {
      await svc.createNote('ai', A, newNote());
      await svc.createNote('ai', A, newNote({ chapterId: C2, revision: 1 }));
      expect((await svc.listNotes('ai', A)).notes).toHaveLength(2);
      expect((await svc.listNotes('ai', A, C2)).notes).toHaveLength(1);
      expect(await status(svc.listNotes('ai', A, HIDDEN))).toBe(404);
      expect(await status(svc.listNotes('ai', A, id(66)))).toBe(404);
    });

    it('keeps a note when its chapter is hidden or changes, and shows it again', async () => {
      hiddenNodes.clear();
      const n = await svc.createNote(
        'ai',
        A,
        newNote({ chapterId: HIDDEN, revision: 1 }),
      );
      hiddenNodes.add(HIDDEN);
      expect((await svc.listNotes('ai', A)).notes).toEqual([]);
      expect(store.notes).toHaveLength(1);
      hiddenNodes.clear();
      expect((await svc.listNotes('ai', A)).notes.map((x) => x.id)).toEqual([
        n.id,
      ]);
      // The chapter moves on to a new revision: the note is untouched.
      store.revisions.set(HIDDEN, 2);
      expect((await svc.listNotes('ai', A, HIDDEN)).notes[0].revision).toBe(1);
    });

    it('edits the text; clearing it turns a note back into a highlight', async () => {
      const n = await svc.createNote('ai', A, newNote());
      const edited = await svc.updateNote('ai', A, n.id, {
        body: '  new words ',
      });
      expect(edited).toMatchObject({ kind: 'note', body: 'new words' });
      const cleared = await svc.updateNote('ai', A, n.id, { body: null });
      expect(cleared).toMatchObject({ kind: 'highlight', body: null });
      const blank = await svc.updateNote('ai', A, n.id, { body: '   ' });
      expect(blank.kind).toBe('highlight');
    });

    it('records the result of re-anchoring and never lowers the revision', async () => {
      const n = await svc.createNote('ai', A, newNote({ revision: 1 }));
      const orphaned = await svc.updateNote('ai', A, n.id, {
        status: HandbookReaderNoteStatus.ORPHANED,
        revision: 3,
      });
      expect(orphaned).toMatchObject({ status: 'orphaned', revision: 3 });
      const reanchored = await svc.updateNote('ai', A, n.id, {
        status: HandbookReaderNoteStatus.OK,
        revision: 2,
        anchor: { exact: 'new passage', prefix: 'x', suffix: 'y' },
      });
      expect(reanchored).toMatchObject({
        status: 'ok',
        revision: 3,
        anchor: { exact: 'new passage', prefix: 'x', suffix: 'y' },
      });
      expect(await status(svc.updateNote('ai', A, n.id, { revision: 4 }))).toBe(
        400,
      );
    });

    it('refuses an empty patch and invalid values', async () => {
      const n = await svc.createNote('ai', A, newNote());
      expect(await status(svc.updateNote('ai', A, n.id, {}))).toBe(400);
      expect(
        await status(svc.updateNote('ai', A, n.id, { anchor: { exact: '' } })),
      ).toBe(400);
      expect(
        await status(svc.updateNote('ai', A, n.id, { body: 'a'.repeat(2001) })),
      ).toBe(400);
    });

    it('404s editing a note on a chapter that is hidden, but lets the reader delete it', async () => {
      hiddenNodes.clear();
      const n = await svc.createNote(
        'ai',
        A,
        newNote({ chapterId: HIDDEN, revision: 1 }),
      );
      hiddenNodes.add(HIDDEN);
      expect(await status(svc.updateNote('ai', A, n.id, { body: 'x' }))).toBe(
        404,
      );
      await svc.deleteNote('ai', A, n.id);
      expect(store.notes).toEqual([]);
    });

    it('deletes, and 404s a second time', async () => {
      const n = await svc.createNote('ai', A, newNote());
      await svc.deleteNote('ai', A, n.id);
      expect(await status(svc.deleteNote('ai', A, n.id))).toBe(404);
    });
  });

  describe("never another reader's data", () => {
    it("B cannot list, read, edit or delete A's notes, and A's note survives the attempts", async () => {
      const mine = await svc.createNote('ai', A, newNote({ body: 'private' }));

      expect((await svc.listNotes('ai', B)).notes).toEqual([]);
      expect((await svc.listNotes('ai', B, C1)).notes).toEqual([]);
      expect(
        await status(svc.updateNote('ai', B, mine.id, { body: 'hijack' })),
      ).toBe(404);
      expect(
        await status(
          svc.updateNote('ai', B, mine.id, {
            status: HandbookReaderNoteStatus.ORPHANED,
          }),
        ),
      ).toBe(404);
      expect(await status(svc.deleteNote('ai', B, mine.id))).toBe(404);

      const still = (await svc.listNotes('ai', A)).notes;
      expect(still).toHaveLength(1);
      expect(still[0]).toMatchObject({ body: 'private', status: 'ok' });
    });

    it("B's sync and A's state never mix", async () => {
      await svc.syncState('ai', A, {
        prefs: { theme: 'dark' },
        progress: { [C1]: { readRevision: 2, readAt: T } },
        bookmarks: [C1],
        last: { chapterId: C1, at: T },
      });
      expect(await svc.getState('ai', B)).toEqual({
        prefs: {},
        progress: {},
        bookmarks: [],
      });
      await svc.syncState('ai', B, { prefs: { theme: 'light' } });
      expect((await svc.getState('ai', A)).prefs).toEqual({ theme: 'dark' });
    });

    it('a note id from one book is not found in another', async () => {
      store.notes.push({
        u: A,
        b: OTHER_BOOK,
        id: id(900),
        chapterId: C1,
        revision: 1,
        kind: HandbookReaderNoteKind.HIGHLIGHT,
        status: HandbookReaderNoteStatus.OK,
        anchor,
        body: null,
        createdAt: T,
        updatedAt: T,
      });
      expect(await status(svc.deleteNote('ai', A, id(900)))).toBe(404);
      expect(
        await status(svc.updateNote('ai', A, id(900), { body: 'x' })),
      ).toBe(404);
      expect(store.notes).toHaveLength(1);
    });

    it('passes only the caller id to every store call (it is never taken from the request body)', async () => {
      const n = await svc.createNote('ai', A, newNote({ userId: B } as never));
      await svc.syncState('ai', A, { userId: B, bookmarks: [C1] });
      await svc.listNotes('ai', A);
      await svc.updateNote('ai', A, n.id, { body: 'x' });
      await svc.addBookmark('ai', A, C2);
      await svc.removeBookmark('ai', A, C2);
      await svc.deleteNote('ai', A, n.id);
      const users = new Set(
        store.calls
          .filter((c) => c.method !== 'publishedRevisions')
          .map((c) => c.userId),
      );
      expect([...users]).toEqual([A]);
    });
  });

  describe('privacy', () => {
    it('never writes a note to the log or into an error', async () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
        (m) => jest.spyOn(console, m).mockImplementation(() => undefined),
      );
      const secret = 'SENTINEL-PRIVATE-NOTE';
      const errors: unknown[] = [];
      try {
        await svc.createNote(
          'ai',
          A,
          newNote({ body: secret, anchor: { exact: secret } }),
        );
        await svc
          .createNote('ai', A, newNote({ body: secret.repeat(200) }))
          .catch((e) => errors.push(e));
        await svc
          .createNote('ai', A, newNote({ chapterId: id(99), body: secret }))
          .catch((e) => errors.push(e));
        await svc
          .createNote('ai', A, newNote({ kind: 'highlight', body: secret }))
          .catch((e) => errors.push(e));
      } finally {
        spies.forEach((s) => s.mockRestore());
      }
      expect(errors.length).toBe(3);
      for (const e of errors) {
        expect(
          JSON.stringify((e as HttpException).getResponse()),
        ).not.toContain('SENTINEL');
      }
      for (const s of spies) expect(s).not.toHaveBeenCalled();
    });
  });
});
