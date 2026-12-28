import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BUG_QUESTION_SOURCE, type BugNote } from './bug-questions.rules';

export interface BugQuestionRow {
  id: string;
  status: 'open' | 'reported' | 'not_bug' | 'withdrawn';
  /** Who it waits on; null: the product owners. */
  askedUserId: number | null;
  askedAt: Date;
  answeredBy: number | null;
}

/** A note's question, and whether what was reported is already dealt with. */
export interface BugLink {
  noteId: string;
  questionId: string;
  status: BugQuestionRow['status'];
  reportDone: boolean;
}

export const BUG_QUESTION_STORE = Symbol('BUG_QUESTION_STORE');

export interface BugQuestionStorePort {
  /** Oldest first. */
  notes(ids: string[]): Promise<BugNote[]>;
  notesOf(questionId: string): Promise<BugNote[]>;
  links(noteIds: string[]): Promise<BugLink[]>;
  /** Those reported as a bug, or in a proposal that is waiting or was accepted. */
  takenUp(noteIds: string[]): Promise<string[]>;
  create(q: {
    title: string;
    noteIds: string[];
    askedUserId: number | null;
  }): Promise<BugQuestionRow>;
  addNotes(questionId: string, noteIds: string[]): Promise<void>;
  open(): Promise<BugQuestionRow[]>;
  /** Answered "Report bug" before `before`, and never filed (the process stopped in between). */
  unfiled(before: Date): Promise<BugQuestionRow[]>;
  toOwners(id: string, now: Date): Promise<void>;
  /** The first answer wins: null when it was already settled. */
  settle(
    id: string,
    status: 'reported' | 'not_bug',
    userId: number,
    now: Date,
  ): Promise<BugQuestionRow | null>;
  /** The report could not be filed: the question waits again. */
  reopen(id: string): Promise<void>;
  setReport(
    id: string,
    report: { id: string; code: string | null },
  ): Promise<void>;
  /** No longer asked: its notes are free to be asked about again. */
  withdraw(id: string): Promise<void>;
  openCardRefs(questionId: string): Promise<string[]>;
  tenantOf(userId: number): Promise<string | null>;
  reminderWorkingDays(): Promise<number>;
}

const ROW = `"id", "status", "askedUserId", "askedAt", "answeredBy"`;
const NOTE = `n."id", n."source", n."authorUserId", u."name" AS "authorName", n."body"`;

@Injectable()
export class BugQuestionStore implements BugQuestionStorePort {
  constructor(private readonly db: DataSource) {}

  notes(ids: string[]): Promise<BugNote[]> {
    return this.db.query(
      `SELECT ${NOTE} FROM "product_hub_notes" n
         LEFT JOIN "users" u ON u."id" = n."authorUserId"
        WHERE n."id" = ANY($1::uuid[]) AND n."withdrawnAt" IS NULL
        ORDER BY n."createdAt", n."id"`,
      [ids],
    );
  }

  notesOf(questionId: string): Promise<BugNote[]> {
    return this.db.query(
      `SELECT ${NOTE} FROM "product_hub_bug_question_notes" x
         JOIN "product_hub_notes" n ON n."id" = x."noteId"
         LEFT JOIN "users" u ON u."id" = n."authorUserId"
        WHERE x."questionId" = $1
        ORDER BY n."createdAt", n."id"`,
      [questionId],
    );
  }

  links(noteIds: string[]): Promise<BugLink[]> {
    return this.db.query(
      `SELECT x."noteId", x."questionId", q."status",
              coalesce(r."stage" IN ('released', 'archived'), false) AS "reportDone"
         FROM "product_hub_bug_question_notes" x
         JOIN "product_hub_bug_questions" q ON q."id" = x."questionId"
         LEFT JOIN "roadmap_opportunities" r ON r."id" = q."reportId"
        WHERE x."noteId" = ANY($1::uuid[])
        ORDER BY q."createdAt", q."id"`,
      [noteIds],
    );
  }

  async takenUp(noteIds: string[]): Promise<string[]> {
    const rows: { noteId: string }[] = await this.db.query(
      `SELECT x."noteId" FROM "product_hub_bug_question_notes" x
         JOIN "product_hub_bug_questions" q ON q."id" = x."questionId"
        WHERE x."noteId" = ANY($1::uuid[]) AND q."status" = 'reported'
        UNION
       SELECT s."noteId" FROM "product_hub_draft_signals" s
         JOIN "product_hub_generated_drafts" g ON g."id" = s."draftId"
        WHERE s."noteId" = ANY($1::uuid[])
          AND g."state" IN ('candidate', 'waiting', 'asking', 'with_owner', 'accepted')`,
      [noteIds],
    );
    return rows.map((r) => r.noteId);
  }

  async create(q: {
    title: string;
    noteIds: string[];
    askedUserId: number | null;
  }): Promise<BugQuestionRow> {
    return this.db.transaction(async (m) => {
      const [row] = await m.query(
        `INSERT INTO "product_hub_bug_questions" ("title", "askedUserId")
         VALUES ($1, $2) RETURNING ${ROW}`,
        [q.title.slice(0, 300), q.askedUserId],
      );
      await m.query(
        `INSERT INTO "product_hub_bug_question_notes" ("noteId", "questionId")
         SELECT unnest($1::uuid[]), $2`,
        [q.noteIds, row.id],
      );
      return row;
    });
  }

  async addNotes(questionId: string, noteIds: string[]) {
    await this.db.query(
      `INSERT INTO "product_hub_bug_question_notes" ("noteId", "questionId")
       SELECT unnest($1::uuid[]), $2 ON CONFLICT DO NOTHING`,
      [noteIds, questionId],
    );
  }

  open(): Promise<BugQuestionRow[]> {
    return this.db.query(
      `SELECT ${ROW} FROM "product_hub_bug_questions"
        WHERE "status" = 'open' ORDER BY "createdAt", "id"`,
    );
  }

  unfiled(before: Date): Promise<BugQuestionRow[]> {
    return this.db.query(
      `SELECT ${ROW} FROM "product_hub_bug_questions"
        WHERE "status" = 'reported' AND "reportId" IS NULL AND "answeredAt" < $1`,
      [before],
    );
  }

  async toOwners(id: string, now: Date) {
    await this.db.query(
      `UPDATE "product_hub_bug_questions" SET "askedUserId" = NULL, "askedAt" = $2
        WHERE "id" = $1 AND "status" = 'open'`,
      [id, now],
    );
  }

  async settle(
    id: string,
    status: 'reported' | 'not_bug',
    userId: number,
    now: Date,
  ): Promise<BugQuestionRow | null> {
    // In a CTE so the answer is rows, never TypeORM's [rows, count] for an UPDATE.
    const rows = await this.db.query(
      `WITH "done" AS (
         UPDATE "product_hub_bug_questions"
            SET "status" = $2, "answeredBy" = $3, "answeredAt" = $4
          WHERE "id" = $1 AND "status" = 'open' RETURNING *)
       SELECT ${ROW} FROM "done"`,
      [id, status, userId, now],
    );
    return rows[0] ?? null;
  }

  async reopen(id: string) {
    await this.db.query(
      `UPDATE "product_hub_bug_questions"
          SET "status" = 'open', "answeredBy" = NULL, "answeredAt" = NULL
        WHERE "id" = $1 AND "status" = 'reported' AND "reportId" IS NULL`,
      [id],
    );
  }

  async setReport(id: string, report: { id: string; code: string | null }) {
    await this.db.query(
      `UPDATE "product_hub_bug_questions" SET "reportId" = $2, "reportCode" = $3
        WHERE "id" = $1`,
      [id, report.id, report.code],
    );
  }

  async withdraw(id: string) {
    await this.db.transaction(async (m) => {
      await m.query(
        `UPDATE "product_hub_bug_questions" SET "status" = 'withdrawn'
          WHERE "id" = $1 AND "status" = 'open'`,
        [id],
      );
      await m.query(
        `DELETE FROM "product_hub_bug_question_notes" x
          USING "product_hub_bug_questions" q
          WHERE q."id" = x."questionId" AND q."id" = $1 AND q."status" = 'withdrawn'`,
        [id],
      );
    });
  }

  async openCardRefs(questionId: string): Promise<string[]> {
    const rows: { externalRef: string }[] = await this.db.query(
      `SELECT "externalRef" FROM "product_hub_decision_cards"
        WHERE "source" = $1 AND "status" = 'open' AND starts_with("externalRef", $2)`,
      [BUG_QUESTION_SOURCE, `${questionId}:`],
    );
    return rows.map((r) => r.externalRef);
  }

  async tenantOf(userId: number): Promise<string | null> {
    const [row] = await this.db.query(
      `SELECT "tenant_id" AS "tenantId" FROM "users" WHERE "id" = $1`,
      [userId],
    );
    return row?.tenantId ?? null;
  }

  async reminderWorkingDays(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT "reminderWorkingDays" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return Number(row?.reminderWorkingDays ?? 2);
  }
}
