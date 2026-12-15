import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import type { NoteInput, NoteSource } from './notes.rules';

export const NOTES_STORE = Symbol('NOTES_STORE');

export interface NoteRow {
  id: string;
  /** Who wrote it: a person, or (later) the product PM Agent. */
  source: NoteSource;
  /** Always set for a person's note. */
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  /** How the words came in. */
  input: NoteInput;
  createdAt: Date;
  withdrawnAt: Date | null;
}

/**
 * Where a batch read starts: notes posted at or after `at`. With `id` (the last note of the
 * previous page) it starts strictly after (`at`, `id`), so notes posted in the same millisecond
 * are neither skipped nor read twice.
 */
export interface NoteCursor {
  at: Date;
  id?: string;
}

/**
 * Notes are append-only: insert, read, and withdraw (which only stamps `withdrawnAt`). There is no
 * method that changes a note's words, on purpose.
 */
export interface NotesStorePort {
  insert(row: {
    source: NoteSource;
    authorUserId: number | null;
    body: string;
    input: NoteInput;
  }): Promise<NoteRow>;
  note(id: string): Promise<NoteRow | null>;
  /** The author's notes not withdrawn, newest first. */
  mine(userId: number, limit: number): Promise<NoteRow[]>;
  /** Stamps `withdrawnAt` on the author's own note; false when not theirs or already withdrawn. */
  withdraw(id: string, userId: number, at: Date): Promise<boolean>;
  /**
   * For the batch packer (nothing reads this yet): notes not withdrawn, from `after` on, oldest
   * first by (createdAt, id), at most `limit`.
   */
  batch(after: NoteCursor, limit: number): Promise<NoteRow[]>;
}

const SELECT = `
  SELECT n."id", n."source", n."authorUserId", u."name" AS "authorName", n."body", n."input",
         n."createdAt", n."withdrawnAt"
    FROM "product_hub_notes" n
    LEFT JOIN "users" u ON u."id" = n."authorUserId"`;

@Injectable()
export class NotesStore implements NotesStorePort {
  constructor(private readonly ds: DataSource) {}

  async insert(row: {
    source: NoteSource;
    authorUserId: number | null;
    body: string;
    input: NoteInput;
  }) {
    const [out] = await this.ds.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input")
       VALUES ($1, $2, $3, $4) RETURNING "id"`,
      [row.source, row.authorUserId, row.body, row.input],
    );
    const note = await this.note(String(out.id));
    if (!note) throw new Error('note insert returned no row');
    return note;
  }

  async note(id: string): Promise<NoteRow | null> {
    const rows: NoteRow[] = await this.ds.query(`${SELECT} WHERE n."id" = $1`, [
      id,
    ]);
    return rows[0] ?? null;
  }

  mine(userId: number, limit: number): Promise<NoteRow[]> {
    return this.ds.query(
      `${SELECT} WHERE n."authorUserId" = $1 AND n."withdrawnAt" IS NULL
        ORDER BY n."createdAt" DESC, n."id" DESC LIMIT $2`,
      [userId, limit],
    );
  }

  async withdraw(id: string, userId: number, at: Date): Promise<boolean> {
    const out: unknown = await this.ds.query(
      `UPDATE "product_hub_notes" SET "withdrawnAt" = $3
        WHERE "id" = $1 AND "authorUserId" = $2 AND "withdrawnAt" IS NULL
        RETURNING "id"`,
      [id, userId, at],
    );
    return returnedRows(out).length > 0;
  }

  batch(after: NoteCursor, limit: number): Promise<NoteRow[]> {
    if (after.id) {
      return this.ds.query(
        `${SELECT} WHERE n."withdrawnAt" IS NULL
            AND (n."createdAt", n."id") > ($1, $2::uuid)
          ORDER BY n."createdAt" ASC, n."id" ASC LIMIT $3`,
        [after.at, after.id, limit],
      );
    }
    return this.ds.query(
      `${SELECT} WHERE n."withdrawnAt" IS NULL AND n."createdAt" >= $1
        ORDER BY n."createdAt" ASC, n."id" ASC LIMIT $2`,
      [after.at, limit],
    );
  }
}
