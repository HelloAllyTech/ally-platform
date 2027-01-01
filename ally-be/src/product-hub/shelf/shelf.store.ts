import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import type { MiniPrd } from '../generator/mini-prd.rules';
import { type EditedDraft, ONE_PAGE_LIMITS } from './one-page.rules';
import { STILL_BUILDING } from './page-changes.store';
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
  /** It waits for someone's answer before it is written again: not lost. */
  waiting: boolean;
}

export interface ShelfStorePort {
  /** People's own proposals, and changes to approved PRDs, that wait: they take shelf places first. */
  peopleWaiting(): Promise<number>;
  /** Researched problems not written yet. */
  backlog(): Promise<number>;
  /** PRDs tried since `since`, whatever became of them. */
  writesSince(since: Date): Promise<number>;
  /** How many PRDs to keep waiting on `day` (IST, YYYY-MM-DD): more when someone asked that day. */
  places(day: string): Promise<number>;
  askForPlaces(day: string, places: number): Promise<void>;
  /**
   * Proposals from before the shelf (no one page), and those written under older rules
   * (`ONE_PAGE_LIMITS.RULES`), go back in line to be written again through its checks; their waiting
   * decision is withdrawn. One a person changed by hand stays. Those hidden because the critic doubted
   * them, or took a neighbour for a repeat, go back too: neither reason is given any more (12-30), so
   * each goes back once. So does an idea whose session wrote a version and then closed (12-31): the
   * Analytics Agent couldn't answer it yet, and sessions word it differently now. Nothing is deleted.
   * Returns how many.
   */
  recheckOld(): Promise<number>;
  /** One the product owner sent back: written next, with their comment. In the decision's `m`. */
  sendBack(
    m: EntityManager,
    draftId: string,
    comment: string,
    userId: number,
  ): Promise<boolean>;
  /** Sent back, and not on the shelf again: it failed the checks, ended, or waits for an answer. */
  fellOut(since: Date): Promise<FellOut[]>;
  /**
   * Only while it waits for the product owner and still reads as `by.before`. False: it was decided,
   * sent back, or someone else changed it first.
   */
  saveEdit(
    draftId: string,
    e: EditedDraft,
    by: { userId: number; before: DraftText },
  ): Promise<boolean>;
  /** Approving part of it: what was kept, in the decision's `m`. */
  saveParts(m: EntityManager, draftId: string, mini: MiniPrd): Promise<void>;
  talk(draftId: string): Promise<TalkRow[]>;
  /** `busy`: one is still being answered. `day_done`: enough for today (`since`). */
  ask(
    draftId: string,
    userId: number,
    body: string,
    since: Date,
  ): Promise<{ id: string } | 'busy' | 'day_done'>;
  answer(id: string, reply: string | null): Promise<void>;
}

/** What a person can change by hand. */
export interface DraftText {
  title: string;
  onePage: unknown;
  miniPrd: unknown;
}

export const SHELF_STORE = Symbol('SHELF_STORE');

/** TypeORM gives `[rows, count]` for an UPDATE … RETURNING. */
const rowsOf = <T = unknown>(out: unknown): T[] =>
  (Array.isArray(out) && Array.isArray(out[0]) ? out[0] : out) as T[];

/** An absent page is NULL, not JSON's null. */
const json = (v: unknown) => (v == null ? null : JSON.stringify(v));

/** A draft `g` written the way we no longer write them, unless a person has worked on it. */
const OLD_PAGE = `(g."onePage" IS NULL
  OR (COALESCE((g."onePage"->>'rules')::int, 0) < ${ONE_PAGE_LIMITS.RULES}
  AND NOT EXISTS (SELECT 1 FROM "product_hub_draft_talk" t
                   WHERE t."draftId" = g."id" AND t."kind" = 'edit')))`;

@Injectable()
export class ShelfStore implements ShelfStorePort {
  constructor(private readonly db: DataSource) {}

  async peopleWaiting() {
    const [row] = await this.db.query(
      `SELECT (SELECT count(*) FROM "product_hub_owner_decisions" d
                 JOIN "product_hub_ideas" i ON i."id" = d."ideaId" AND i."archivedAt" IS NULL
                WHERE d."status" = 'waiting' AND d."origin" = 'manual' AND i."state" = 'in_interview')::int
            + (SELECT count(*) FROM "product_hub_page_changes" c
                 JOIN "product_hub_opportunities" o ON o."id" = c."opportunityId"
                 JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
                WHERE c."status" = 'waiting' AND ${STILL_BUILDING})::int AS "n"`,
    );
    return Number(row?.n ?? 0);
  }

  async backlog() {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts"
        WHERE "state" = 'candidate' AND "draftRunId" IS NULL
          -- 01-01: opportunities chosen for a goal. Notes waiting are read by the next plan.
          AND "card" ? 'opportunity'`,
    );
    return Number(row?.n ?? 0);
  }

  async writesSince(since: Date) {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n"
         FROM "product_hub_generation_runs"
        WHERE "trigger" = 'candidate' AND "status" <> 'skipped' AND "startedAt" >= $1
          -- ally-ai was down: nothing was written, so it takes nothing from the day.
          AND "stopReason" IS DISTINCT FROM 'start_failed'
          -- A session has one idea. A run of several is from before sessions (12-31) and cost cents.
          AND COALESCE(("inputCounts"->>'candidates')::int, 1) = 1`,
      [since],
    );
    return Number(row?.n ?? 0);
  }

  async places(day: string) {
    const [row] = await this.db.query(
      `SELECT "shelfPlaces" AS "n" FROM "product_hub_settings"
        WHERE "id" = 1 AND "shelfPlacesOn" = $1::date`,
      [day],
    );
    return Math.max(SHELF.PLACES, Number(row?.n ?? 0));
  }

  async askForPlaces(day: string, places: number) {
    await this.db.query(
      `UPDATE "product_hub_settings" SET "shelfPlaces" = $2, "shelfPlacesOn" = $1::date
        WHERE "id" = 1`,
      [day, Math.min(SHELF.PLACES_MAX, places)],
    );
  }

  async recheckOld() {
    return this.db.transaction(async (m) => {
      // The decision first, as a decision being made does, so the two never wait on each other.
      await m.query(
        `UPDATE "product_hub_owner_decisions"
            SET "status" = 'withdrawn', "reason" = $1, "decidedAt" = now(), "updatedAt" = now()
          WHERE "status" = 'waiting' AND "generatedDraftId" IN (
            SELECT g."id" FROM "product_hub_generated_drafts" g
             WHERE g."state" = 'with_owner' AND ${OLD_PAGE})`,
        [LEFT_SHELF.RECHECK],
      );
      const rows = rowsOf<{ id: string }>(
        await m.query(
          `UPDATE "product_hub_generated_drafts" g
              SET "state" = 'candidate', "reaction" = NULL, "reactedBy" = NULL, "reactedAt" = NULL,
                  "draftRunId" = NULL, "withOwnerAt" = NULL, "againAt" = now(),
                  "againComment" = NULL, "updatedAt" = now()
            WHERE g."state" IN ('asking', 'with_owner') AND ${OLD_PAGE}
              AND NOT EXISTS (SELECT 1 FROM "product_hub_owner_decisions" d
                               WHERE d."generatedDraftId" = g."id" AND d."status" = 'waiting')
            RETURNING "id"`,
        ),
      );
      const doubted = rowsOf<{ id: string }>(
        await m.query(
          `UPDATE "product_hub_generated_drafts"
              SET "state" = 'candidate', "reaction" = NULL, "reactedBy" = NULL, "reactedAt" = NULL,
                  "draftRunId" = NULL, "dropReason" = NULL, "againAt" = now(), "updatedAt" = now()
            WHERE "state" = 'dropped' AND ("dropReason" LIKE 'the critic said no:%'
                   OR "dropReason" LIKE 'Same root cause as %'
                   OR ("dropReason" LIKE 'session closed:%' AND EXISTS (
                     SELECT 1 FROM "product_hub_generation_runs" r
                      WHERE r."id" = "draftRunId"
                        AND (r."report"->'sessions'->"themeKey"->>'versions')::int > 0)))
            RETURNING "id"`,
        ),
      );
      return rows.length + doubted.length;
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
      `SELECT "id", "title", "againComment" AS "comment", "updatedAt" AS "at",
              "state" = 'waiting' AS "waiting",
              CASE WHEN "state" = 'waiting' THEN NULL
                   WHEN "dropReason" LIKE 'stopped:same_as:%' THEN 'Someone said it is the same as other work.'
                   WHEN "dropReason" LIKE 'stopped:%' THEN 'Someone said it is not a problem.'
                   WHEN "state" = 'lapsed' THEN 'Nobody could answer the question it needed.'
                   ELSE "dropReason" END AS "reason"
         FROM "product_hub_generated_drafts"
        WHERE "state" IN ('dropped', 'lapsed', 'waiting') AND "againComment" IS NOT NULL AND "updatedAt" >= $1
        ORDER BY "updatedAt" DESC LIMIT 5`,
      [since],
    );
  }

  async saveEdit(
    draftId: string,
    e: EditedDraft,
    by: { userId: number; before: DraftText },
  ) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        draftId,
      ]);
      const out = await m.query(
        `UPDATE "product_hub_generated_drafts"
            SET "title" = $2, "onePage" = $3::jsonb, "miniPrd" = $4::jsonb, "updatedAt" = now()
          WHERE "id" = $1 AND "state" = 'with_owner' AND "title" = $5
            AND "onePage" IS NOT DISTINCT FROM $6::jsonb
            AND "miniPrd" IS NOT DISTINCT FROM $7::jsonb
          RETURNING "id"`,
        [
          draftId,
          e.title,
          json(e.onePage),
          json(e.miniPrd),
          by.before.title,
          json(by.before.onePage),
          json(by.before.miniPrd),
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

  async ask(draftId: string, userId: number, body: string, since: Date) {
    return this.db.transaction(async (m) => {
      // One at a time across the Hub, so two clicks can't both pass the checks below.
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        'draft_talk',
      ]);
      const [n] = await m.query(
        `SELECT count(*) FILTER (WHERE "createdAt" >= $2)::int AS "today",
                count(*) FILTER (WHERE "draftId" = $1 AND "status" = 'working'
                                   AND "createdAt" >= $3)::int AS "working"
           FROM "product_hub_draft_talk" WHERE "kind" = 'question'`,
        [draftId, since, new Date(Date.now() - SHELF.TALK_STALE_MS)],
      );
      if (n.working) return 'busy' as const;
      if (n.today >= SHELF.ASKS_PER_DAY) return 'day_done' as const;
      const [row] = await m.query(
        `INSERT INTO "product_hub_draft_talk" ("draftId", "userId", "kind", "body", "status")
         VALUES ($1, $2, 'question', $3, 'working') RETURNING "id"`,
        [draftId, userId, body],
      );
      return { id: row.id as string };
    });
  }

  async answer(id: string, reply: string | null) {
    await this.db.query(
      `UPDATE "product_hub_draft_talk" SET "status" = $2, "reply" = $3 WHERE "id" = $1`,
      [id, reply ? 'done' : 'failed', reply],
    );
  }
}
