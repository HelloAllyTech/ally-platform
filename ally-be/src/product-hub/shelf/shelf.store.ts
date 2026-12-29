import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import type { MiniPrd } from '../generator/mini-prd.rules';
import type { EditedDraft } from './one-page.rules';
import { LEFT_SHELF, SHELF } from './shelf.constants';

export interface TalkRow {
  id: string;
  userId: number | null;
  userName: string | null;
  kind: 'question' | 'edit';
  body: string;
  status: 'working' | 'done' | 'failed';
  reply: string | null;
  createdAt: Date;
}

export interface FellOut {
  id: string;
  title: string;
  reason: string | null;
  comment: string;
  at: Date;
}

export interface ShelfStorePort {
  /** People's own proposals waiting for a decision: they take shelf places first. */
  peopleWaiting(): Promise<number>;
  /** Researched problems not written yet. */
  backlog(): Promise<number>;
  /** Runs that wrote PRDs since `since`. */
  writesSince(since: Date): Promise<number>;
  /**
   * Proposals from before the shelf (no one page) go back in line to be written again through its
   * checks; their waiting decision is withdrawn. Nothing is deleted. Returns how many.
   */
  recheckOld(): Promise<number>;
  /** One the product owner sent back: written next, with their comment. In the decision's `m`. */
  sendBack(
    m: EntityManager,
    draftId: string,
    comment: string,
    userId: number,
  ): Promise<boolean>;
  /** Sent back, then failed the checks when it was written again. */
  fellOut(since: Date): Promise<FellOut[]>;
  /** Only while it waits for the product owner. False: it was decided or sent back. */
  saveEdit(
    draftId: string,
    e: EditedDraft,
    by: { userId: number; before: Record<string, unknown> },
  ): Promise<boolean>;
  /** Approving part of it: what was kept, in the decision's `m`. */
  saveParts(m: EntityManager, draftId: string, mini: MiniPrd): Promise<void>;
  talk(draftId: string): Promise<TalkRow[]>;
  ask(draftId: string, userId: number, body: string): Promise<string>;
  answer(id: string, reply: string | null): Promise<void>;
}

export const SHELF_STORE = Symbol('SHELF_STORE');

/** TypeORM gives `[rows, count]` for an UPDATE … RETURNING. */
const rowsOf = <T = unknown>(out: unknown): T[] =>
  (Array.isArray(out) && Array.isArray(out[0]) ? out[0] : out) as T[];

@Injectable()
export class ShelfStore implements ShelfStorePort {
  constructor(private readonly db: DataSource) {}

  async peopleWaiting() {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_owner_decisions" d
         JOIN "product_hub_ideas" i ON i."id" = d."ideaId" AND i."archivedAt" IS NULL
        WHERE d."status" = 'waiting' AND d."origin" = 'manual' AND i."state" = 'in_interview'`,
    );
    return Number(row?.n ?? 0);
  }

  async backlog() {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts"
        WHERE "state" = 'candidate' AND "draftRunId" IS NULL`,
    );
    return Number(row?.n ?? 0);
  }

  async writesSince(since: Date) {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generation_runs"
        WHERE "trigger" = 'candidate' AND "status" <> 'skipped' AND "startedAt" >= $1`,
      [since],
    );
    return Number(row?.n ?? 0);
  }

  async recheckOld() {
    return this.db.transaction(async (m) => {
      const rows = rowsOf<{ id: string }>(
        await m.query(
          `UPDATE "product_hub_generated_drafts"
              SET "state" = 'candidate', "reaction" = NULL, "reactedBy" = NULL, "reactedAt" = NULL,
                  "draftRunId" = NULL, "withOwnerAt" = NULL, "againAt" = now(),
                  "againComment" = NULL, "updatedAt" = now()
            WHERE "state" IN ('asking', 'with_owner') AND "onePage" IS NULL
            RETURNING "id"`,
        ),
      );
      if (rows.length)
        await m.query(
          `UPDATE "product_hub_owner_decisions"
              SET "status" = 'withdrawn', "reason" = $2, "decidedAt" = now(), "updatedAt" = now()
            WHERE "generatedDraftId" = ANY($1::uuid[]) AND "status" = 'waiting'`,
          [rows.map((r) => r.id), LEFT_SHELF.RECHECK],
        );
      return rows.length;
    });
  }

  async sendBack(
    m: EntityManager,
    draftId: string,
    comment: string,
    userId: number,
  ) {
    const out = await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'candidate', "reaction" = 'up', "reactedBy" = $3, "reactedAt" = now(),
              "draftRunId" = NULL, "withOwnerAt" = NULL, "againAt" = now(), "againComment" = $2,
              "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'with_owner' RETURNING "id"`,
      [draftId, comment, userId],
    );
    return rowsOf(out).length > 0;
  }

  fellOut(since: Date): Promise<FellOut[]> {
    return this.db.query(
      `SELECT "id", "title", "dropReason" AS "reason", "againComment" AS "comment", "updatedAt" AS "at"
         FROM "product_hub_generated_drafts"
        WHERE "state" = 'dropped' AND "againComment" IS NOT NULL AND "updatedAt" >= $1
        ORDER BY "updatedAt" DESC LIMIT 5`,
      [since],
    );
  }

  async saveEdit(
    draftId: string,
    e: EditedDraft,
    by: { userId: number; before: Record<string, unknown> },
  ) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        draftId,
      ]);
      const out = await m.query(
        `UPDATE "product_hub_generated_drafts"
            SET "title" = $2, "onePage" = $3::jsonb, "miniPrd" = $4::jsonb, "updatedAt" = now()
          WHERE "id" = $1 AND "state" = 'with_owner' RETURNING "id"`,
        [
          draftId,
          e.title,
          JSON.stringify(e.onePage),
          JSON.stringify(e.miniPrd),
        ],
      );
      if (!rowsOf(out).length) return false;
      await m.query(
        `INSERT INTO "product_hub_draft_talk" ("draftId", "userId", "kind", "body", "detail")
         VALUES ($1, $2, 'edit', $3, $4::jsonb)`,
        [
          draftId,
          by.userId,
          `Changed ${e.changed.join(', ')}.`,
          JSON.stringify({ before: by.before }),
        ],
      );
      return true;
    });
  }

  async saveParts(m: EntityManager, draftId: string, mini: MiniPrd) {
    await m.query(
      `UPDATE "product_hub_generated_drafts" SET "miniPrd" = $2::jsonb, "updatedAt" = now()
        WHERE "id" = $1`,
      [draftId, JSON.stringify(mini)],
    );
  }

  async talk(draftId: string): Promise<TalkRow[]> {
    const rows: TalkRow[] = await this.db.query(
      `SELECT t."id", t."userId", u."name" AS "userName", t."kind", t."body",
              CASE WHEN t."status" = 'working' AND t."createdAt" < $2 THEN 'failed'
                   ELSE t."status" END AS "status",
              t."reply", t."createdAt"
         FROM "product_hub_draft_talk" t
         LEFT JOIN "users" u ON u."id" = t."userId"
        WHERE t."draftId" = $1
        ORDER BY t."createdAt" DESC LIMIT $3`,
      [draftId, new Date(Date.now() - SHELF.TALK_STALE_MS), SHELF.TALK_MAX],
    );
    return rows.reverse();
  }

  async ask(draftId: string, userId: number, body: string) {
    const [row] = await this.db.query(
      `INSERT INTO "product_hub_draft_talk" ("draftId", "userId", "kind", "body", "status")
       VALUES ($1, $2, 'question', $3, 'working') RETURNING "id"`,
      [draftId, userId, body],
    );
    return row.id as string;
  }

  async answer(id: string, reply: string | null) {
    await this.db.query(
      `UPDATE "product_hub_draft_talk" SET "status" = $2, "reply" = $3 WHERE "id" = $1`,
      [id, reply ? 'done' : 'failed', reply],
    );
  }
}
