import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  HandbookReaderNoteKind,
  HandbookReaderNoteStatus,
} from '../enum/handbook.enum';
import { ReaderNoteView } from '../type/handbook-reader.types';
import {
  Anchor,
  LastRead,
  PrefsRecord,
  ProgressValue,
  sanitiseStoredPrefs,
} from '../util/handbook-reader.util';

/**
 * Everything a signed-in reader's synced state reads and writes in Postgres, and nothing else.
 *
 * Every statement is scoped to the caller: it filters on `user_id`, and a row addressed by id also
 * names its `handbook_id`, so one reader can neither see nor touch another's data, and a note id
 * from one book answers "not found" in another. The user id always comes from the verified token,
 * never from the request body. No statement is built from request text; no value is logged.
 *
 * Methods take a `db` so a merge can run its reads and writes in one transaction that holds a
 * per-reader advisory lock (two devices syncing at once are applied one after the other).
 */

export interface Queryable {
  query(sql: string, parameters?: unknown[]): Promise<any>;
}

export interface StoredReaderState {
  prefs: PrefsRecord;
  prefsUpdatedAt: Date | null;
  last: LastRead | null;
}

export interface NotePatch {
  body?: { value: string | null };
  status?: HandbookReaderNoteStatus;
  revision?: number;
  anchor?: Anchor;
}

/**
 * TypeORM answers an UPDATE or DELETE ... RETURNING with `[rows, affectedCount]` instead of the
 * rows. Normalise both shapes to the rows.
 */
const rowsOf = (raw: unknown): Record<string, unknown>[] =>
  Array.isArray(raw) &&
  raw.length === 2 &&
  Array.isArray(raw[0]) &&
  typeof raw[1] === 'number'
    ? raw[0]
    : (raw as Record<string, unknown>[]);

const NOTE_COLUMNS = `id, node_id, revision, kind, status, exact, prefix, suffix, body,
                      created_at, updated_at`;

@Injectable()
export class HandbookReaderStoreService {
  constructor(private readonly dataSource: DataSource) {}

  /** Run `fn` in a transaction holding this reader's lock for this book. */
  transaction<T>(
    userId: number,
    handbookId: string,
    fn: (db: Queryable) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `SELECT pg_advisory_xact_lock($1::int, hashtext($2::text))`,
        [userId, handbookId],
      );
      return fn(manager);
    });
  }

  get db(): Queryable {
    return this.dataSource;
  }

  /** The revision each chapter of the published version is at, by node id. */
  async publishedRevisions(versionId: string): Promise<Map<string, number>> {
    const rows = await this.dataSource.query(
      `SELECT vn.node_id, cv.revision
         FROM handbook_version_nodes vn
         JOIN handbook_chapter_versions cv ON cv.id = vn.chapter_version_id
        WHERE vn.version_id = $1`,
      [versionId],
    );
    return new Map(
      rows.map((r: Record<string, unknown>) => [
        r.node_id as string,
        Number(r.revision),
      ]),
    );
  }

  // ── State ────────────────────────────────────────────────────────────────────────────────────

  async getState(
    db: Queryable,
    userId: number,
    handbookId: string,
  ): Promise<StoredReaderState | null> {
    const rows = await db.query(
      `SELECT prefs, prefs_updated_at, last
         FROM handbook_reader_state
        WHERE user_id = $1 AND handbook_id = $2`,
      [userId, handbookId],
    );
    const r = rows[0];
    if (!r) return null;
    const last = r.last as { chapterId?: unknown; at?: unknown } | null;
    const at = typeof last?.at === 'string' ? new Date(last.at) : null;
    return {
      prefs: sanitiseStoredPrefs(r.prefs),
      prefsUpdatedAt: (r.prefs_updated_at as Date | null) ?? null,
      last:
        typeof last?.chapterId === 'string' && at && !Number.isNaN(at.getTime())
          ? { chapterId: last.chapterId, at }
          : null,
    };
  }

  async upsertState(
    db: Queryable,
    userId: number,
    handbookId: string,
    state: StoredReaderState,
  ): Promise<void> {
    await db.query(
      `INSERT INTO handbook_reader_state (user_id, handbook_id, prefs, prefs_updated_at, last)
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb)
       ON CONFLICT (user_id, handbook_id) DO UPDATE
          SET prefs = EXCLUDED.prefs,
              prefs_updated_at = EXCLUDED.prefs_updated_at,
              last = EXCLUDED.last,
              updated_at = now()`,
      [
        userId,
        handbookId,
        JSON.stringify(state.prefs),
        state.prefsUpdatedAt,
        state.last
          ? JSON.stringify({
              chapterId: state.last.chapterId,
              at: state.last.at.toISOString(),
            })
          : null,
      ],
    );
  }

  // ── Progress ─────────────────────────────────────────────────────────────────────────────────

  async getProgress(
    db: Queryable,
    userId: number,
    nodeIds: string[],
  ): Promise<Map<string, ProgressValue>> {
    if (nodeIds.length === 0) return new Map();
    const rows = await db.query(
      `SELECT node_id, read_revision, read_at
         FROM handbook_reader_progress
        WHERE user_id = $1 AND node_id = ANY($2::uuid[])`,
      [userId, nodeIds],
    );
    return new Map(
      rows.map((r: Record<string, unknown>) => [
        r.node_id as string,
        { readRevision: Number(r.read_revision), readAt: r.read_at as Date },
      ]),
    );
  }

  async upsertProgress(
    db: Queryable,
    userId: number,
    rows: { nodeId: string; value: ProgressValue }[],
  ): Promise<void> {
    if (rows.length === 0) return;
    await db.query(
      `INSERT INTO handbook_reader_progress (user_id, node_id, read_revision, read_at)
       SELECT $1, t.node_id, t.read_revision, t.read_at
         FROM unnest($2::uuid[], $3::int[], $4::timestamptz[])
              AS t(node_id, read_revision, read_at)
       ON CONFLICT (user_id, node_id) DO UPDATE
          SET read_revision = EXCLUDED.read_revision,
              read_at = EXCLUDED.read_at,
              updated_at = now()`,
      [
        userId,
        rows.map((r) => r.nodeId),
        rows.map((r) => r.value.readRevision),
        rows.map((r) => r.value.readAt),
      ],
    );
  }

  // ── Bookmarks ────────────────────────────────────────────────────────────────────────────────

  /** The caller's bookmarks among `nodeIds`, oldest first. */
  async getBookmarks(
    db: Queryable,
    userId: number,
    nodeIds: string[],
  ): Promise<string[]> {
    if (nodeIds.length === 0) return [];
    const rows = await db.query(
      `SELECT node_id FROM handbook_reader_bookmarks
        WHERE user_id = $1 AND node_id = ANY($2::uuid[])
        ORDER BY created_at, node_id`,
      [userId, nodeIds],
    );
    return rows.map((r: Record<string, unknown>) => r.node_id as string);
  }

  /** How many bookmarks the caller has in this book (counting chapters since hidden). */
  async countBookmarks(
    db: Queryable,
    userId: number,
    handbookId: string,
  ): Promise<number> {
    const rows = await db.query(
      `SELECT count(*)::int AS n
         FROM handbook_reader_bookmarks b
         JOIN handbook_nodes n ON n.id = b.node_id
        WHERE b.user_id = $1 AND n.handbook_id = $2`,
      [userId, handbookId],
    );
    return rows[0]?.n ?? 0;
  }

  async insertBookmarks(
    db: Queryable,
    userId: number,
    nodeIds: string[],
  ): Promise<void> {
    if (nodeIds.length === 0) return;
    await db.query(
      `INSERT INTO handbook_reader_bookmarks (user_id, node_id)
       SELECT $1, x FROM unnest($2::uuid[]) AS x
       ON CONFLICT (user_id, node_id) DO NOTHING`,
      [userId, nodeIds],
    );
  }

  async deleteBookmark(
    db: Queryable,
    userId: number,
    nodeId: string,
  ): Promise<void> {
    await db.query(
      `DELETE FROM handbook_reader_bookmarks WHERE user_id = $1 AND node_id = $2`,
      [userId, nodeId],
    );
  }

  // ── Notes ────────────────────────────────────────────────────────────────────────────────────

  private toNote(r: Record<string, unknown>): ReaderNoteView {
    return {
      id: r.id as string,
      chapterId: r.node_id as string,
      revision: Number(r.revision),
      kind: r.kind as HandbookReaderNoteKind,
      status: r.status as HandbookReaderNoteStatus,
      anchor: {
        exact: r.exact as string,
        prefix: r.prefix as string,
        suffix: r.suffix as string,
      },
      body: (r.body as string | null) ?? null,
      createdAt: (r.created_at as Date).toISOString(),
      updatedAt: (r.updated_at as Date).toISOString(),
    };
  }

  /** The caller's notes in this book on the given chapters, oldest first. */
  async listNotes(
    db: Queryable,
    userId: number,
    handbookId: string,
    nodeIds: string[],
  ): Promise<ReaderNoteView[]> {
    if (nodeIds.length === 0) return [];
    const rows = await db.query(
      `SELECT ${NOTE_COLUMNS}
         FROM handbook_reader_notes
        WHERE user_id = $1 AND handbook_id = $2 AND node_id = ANY($3::uuid[])
        ORDER BY created_at, id`,
      [userId, handbookId, nodeIds],
    );
    return rows.map((r: Record<string, unknown>) => this.toNote(r));
  }

  async getNote(
    db: Queryable,
    userId: number,
    handbookId: string,
    id: string,
  ): Promise<ReaderNoteView | null> {
    const rows = await db.query(
      `SELECT ${NOTE_COLUMNS}
         FROM handbook_reader_notes
        WHERE id = $1 AND user_id = $2 AND handbook_id = $3`,
      [id, userId, handbookId],
    );
    return rows[0] ? this.toNote(rows[0]) : null;
  }

  async countNotes(
    db: Queryable,
    userId: number,
    handbookId: string,
    nodeId: string,
  ): Promise<{ book: number; chapter: number }> {
    const rows = await db.query(
      `SELECT count(*)::int AS book,
              (count(*) FILTER (WHERE node_id = $3))::int AS chapter
         FROM handbook_reader_notes
        WHERE user_id = $1 AND handbook_id = $2`,
      [userId, handbookId, nodeId],
    );
    return { book: rows[0]?.book ?? 0, chapter: rows[0]?.chapter ?? 0 };
  }

  async insertNote(
    db: Queryable,
    input: {
      userId: number;
      handbookId: string;
      nodeId: string;
      revision: number;
      kind: HandbookReaderNoteKind;
      anchor: Anchor;
      body: string | null;
    },
  ): Promise<ReaderNoteView> {
    const rows = await db.query(
      `INSERT INTO handbook_reader_notes
              (user_id, handbook_id, node_id, revision, kind, exact, prefix, suffix, body)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${NOTE_COLUMNS}`,
      [
        input.userId,
        input.handbookId,
        input.nodeId,
        input.revision,
        input.kind,
        input.anchor.exact,
        input.anchor.prefix,
        input.anchor.suffix,
        input.body,
      ],
    );
    return this.toNote(rows[0]);
  }

  /** Apply a patch to one of the caller's notes; null when it is not theirs (or not in this book). */
  async updateNote(
    db: Queryable,
    userId: number,
    handbookId: string,
    id: string,
    patch: NotePatch,
  ): Promise<ReaderNoteView | null> {
    const rows = rowsOf(
      await db.query(
        `UPDATE handbook_reader_notes
          SET kind = CASE WHEN $4::boolean THEN
                        (CASE WHEN $5::text IS NULL THEN 'highlight' ELSE 'note' END)
                      ELSE kind END,
              body = CASE WHEN $4::boolean THEN $5::text ELSE body END,
              status = COALESCE($6::text, status),
              revision = GREATEST(revision, COALESCE($7::int, revision)),
              exact = COALESCE($8::text, exact),
              prefix = COALESCE($9::text, prefix),
              suffix = COALESCE($10::text, suffix),
              updated_at = now()
        WHERE id = $1 AND user_id = $2 AND handbook_id = $3
        RETURNING ${NOTE_COLUMNS}`,
        [
          id,
          userId,
          handbookId,
          patch.body !== undefined,
          patch.body?.value ?? null,
          patch.status ?? null,
          patch.revision ?? null,
          patch.anchor?.exact ?? null,
          patch.anchor?.prefix ?? null,
          patch.anchor?.suffix ?? null,
        ],
      ),
    );
    return rows[0] ? this.toNote(rows[0]) : null;
  }

  async deleteNote(
    db: Queryable,
    userId: number,
    handbookId: string,
    id: string,
  ): Promise<boolean> {
    const rows = rowsOf(
      await db.query(
        `DELETE FROM handbook_reader_notes
          WHERE id = $1 AND user_id = $2 AND handbook_id = $3
          RETURNING id`,
        [id, userId, handbookId],
      ),
    );
    return rows.length > 0;
  }
}
