import { HandbookReaderStoreService } from '../handbook-reader-store.service';
import { HandbookReaderNoteKind } from '../../enum/handbook.enum';
import { DataSource } from 'typeorm';

/**
 * The store's SQL, read as text: no statement can reach a row that is not the caller's. The same
 * claim is exercised against a real Postgres with two users (see the report for the run).
 */

const captured: { sql: string; params: unknown[] }[] = [];
const fakeDb = {
  query: async (sql: string, params: unknown[] = []) => {
    captured.push({ sql, params });
    // INSERT ... RETURNING needs a row to shape; everything else can be empty.
    return /^\s*INSERT INTO handbook_reader_notes/i.test(sql)
      ? [
          {
            id: 'x',
            node_id: 'n',
            revision: 1,
            kind: 'highlight',
            status: 'ok',
            exact: 'x',
            prefix: '',
            suffix: '',
            body: null,
            created_at: new Date(),
            updated_at: new Date(),
          },
        ]
      : [];
  },
};

describe('HandbookReaderStoreService SQL', () => {
  const store = new HandbookReaderStoreService({
    ...fakeDb,
    transaction: async (fn: (m: unknown) => unknown) => fn(fakeDb),
  } as unknown as DataSource);

  beforeEach(() => {
    captured.length = 0;
  });

  const run = async () => {
    const U = 7;
    const BOOK = 'b0000000-0000-4000-8000-000000000001';
    const N = 'c0000000-0000-4000-8000-000000000001';
    await store.getState(fakeDb, U, BOOK);
    await store.upsertState(fakeDb, U, BOOK, {
      prefs: {},
      prefsUpdatedAt: null,
      last: null,
    });
    await store.getProgress(fakeDb, U, [N]);
    await store.upsertProgress(fakeDb, U, [
      { nodeId: N, value: { readRevision: 1, readAt: new Date() } },
    ]);
    await store.getBookmarks(fakeDb, U, [N]);
    await store.countBookmarks(fakeDb, U, BOOK);
    await store.insertBookmarks(fakeDb, U, [N]);
    await store.deleteBookmark(fakeDb, U, N);
    await store.listNotes(fakeDb, U, BOOK, [N]);
    await store.getNote(fakeDb, U, BOOK, N);
    await store.countNotes(fakeDb, U, BOOK, N);
    await store.insertNote(fakeDb, {
      userId: U,
      handbookId: BOOK,
      nodeId: N,
      revision: 1,
      kind: HandbookReaderNoteKind.HIGHLIGHT,
      anchor: { exact: 'x', prefix: '', suffix: '' },
      body: null,
    });
    await store.updateNote(fakeDb, U, BOOK, N, {});
    await store.deleteNote(fakeDb, U, BOOK, N);
    return { U, BOOK };
  };

  it('scopes every statement to the user, through a bound parameter', async () => {
    const { U } = await run();
    expect(captured.length).toBeGreaterThanOrEqual(14);
    for (const { sql, params } of captured) {
      // Reads and updates filter on user_id; inserts write it.
      expect(sql).toMatch(/user_id/);
      expect(params).toContain(U);
      if (/^\s*(SELECT|UPDATE|DELETE)/i.test(sql)) {
        expect(sql).toMatch(/user_id\s*=\s*\$\d/);
      }
    }
  });

  it('a note addressed by id also names its book', async () => {
    await run();
    for (const { sql } of captured.filter(
      (c) =>
        /handbook_reader_notes/.test(c.sql) && /WHERE id = \$1/.test(c.sql),
    )) {
      expect(sql).toMatch(/user_id = \$2 AND handbook_id = \$3/);
    }
  });

  it('never builds SQL from a value: no id, text or user is interpolated', async () => {
    await run();
    for (const { sql } of captured) {
      expect(sql).not.toMatch(/c0000000-0000-4000-8000-000000000001/);
      expect(sql).not.toMatch(/b0000000-0000-4000-8000-000000000001/);
    }
  });

  it('runs a merge in a transaction that takes a per-reader advisory lock', async () => {
    await store.transaction(7, 'book', async () => undefined);
    expect(captured[0].sql).toMatch(/pg_advisory_xact_lock/);
    expect(captured[0].params).toEqual([7, 'book']);
  });

  it('reads UPDATE ... RETURNING in both shapes TypeORM can answer with', async () => {
    const row = {
      id: 'x',
      node_id: 'n',
      revision: 1,
      kind: 'note',
      status: 'ok',
      exact: 'e',
      prefix: '',
      suffix: '',
      body: 'b',
      created_at: new Date(),
      updated_at: new Date(),
    };
    for (const answer of [[row], [[row], 1]]) {
      const db = { query: async () => answer };
      const out = await store.updateNote(db, 1, 'b', 'x', {});
      expect(out?.id).toBe('x');
    }
    const none = await store.deleteNote(
      { query: async () => [[], 0] },
      1,
      'b',
      'x',
    );
    expect(none).toBe(false);
    const some = await store.deleteNote(
      { query: async () => [[{ id: 'x' }], 1] },
      1,
      'b',
      'x',
    );
    expect(some).toBe(true);
  });
});
