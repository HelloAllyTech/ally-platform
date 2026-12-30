import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { OnePage } from './one-page.rules';
import type { BetChange, BetPart } from './page-changes.rules';

export interface PageChangeRow {
  id: string;
  opportunityId: string;
  ideaId: string;
  code: string;
  title: string;
  before: OnePage;
  page: OnePage;
  changed: BetPart[];
  why: string;
  status: 'waiting' | 'accepted' | 'rejected' | 'withdrawn';
  askedBy: number | null;
  askedByName: string | null;
  askedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  comment: string | null;
}

export interface PageChangeStorePort {
  /** Waiting for the product owner, oldest first. One of a PRD released or closed since is left out. */
  waiting(): Promise<PageChangeRow[]>;
  one(id: string): Promise<PageChangeRow | null>;
  /** The newest one that was not taken back. */
  latest(opportunityId: string): Promise<PageChangeRow | null>;
  /** Replaces one that waits. `accepted`: a product owner made it, so nobody is asked. */
  add(
    opportunityId: string,
    c: BetChange & { before: OnePage },
    userId: number,
    status: 'waiting' | 'accepted',
  ): Promise<string>;
  /** False: it no longer waits, or its PRD was released or closed. */
  decide(
    id: string,
    d: { yes: boolean; userId: number; comment: string | null },
  ): Promise<boolean>;
  takeBack(opportunityId: string): Promise<boolean>;
  notify(row: PageChangeRow, actorUserId: number, text: string): Promise<void>;
}

export const PAGE_CHANGE_STORE = Symbol('PAGE_CHANGE_STORE');

const rowsOf = <T = unknown>(out: unknown): T[] =>
  (Array.isArray(out) && Array.isArray(out[0]) ? out[0] : out) as T[];

/** Still being built: a released PRD is judged by the bet it was released with. */
export const STILL_BUILDING = `o."releasedAt" IS NULL AND o."archivedAt" IS NULL
  AND o."notPursuingAt" IS NULL AND i."archivedAt" IS NULL`;

const SELECT = `
  SELECT c."id", c."opportunityId", o."ideaId", o."code", i."title", c."before", c."page",
         c."changed", c."why", c."status", c."askedBy", a."name" AS "askedByName", c."askedAt",
         d."name" AS "decidedByName", c."decidedAt", c."comment"
    FROM "product_hub_page_changes" c
    JOIN "product_hub_opportunities" o ON o."id" = c."opportunityId"
    JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
    LEFT JOIN "users" a ON a."id" = c."askedBy"
    LEFT JOIN "users" d ON d."id" = c."decidedBy"`;

@Injectable()
export class PageChangeStore implements PageChangeStorePort {
  constructor(private readonly db: DataSource) {}

  waiting(): Promise<PageChangeRow[]> {
    return this.db.query(
      `${SELECT} WHERE c."status" = 'waiting' AND ${STILL_BUILDING} ORDER BY c."askedAt", c."id"`,
    );
  }

  async one(id: string) {
    const [row] = await this.db.query(`${SELECT} WHERE c."id" = $1`, [id]);
    return (row as PageChangeRow) ?? null;
  }

  async latest(opportunityId: string) {
    const [row] = await this.db.query(
      `${SELECT} WHERE c."opportunityId" = $1 AND c."status" <> 'withdrawn'
        ORDER BY c."askedAt" DESC, c."id" LIMIT 1`,
      [opportunityId],
    );
    return (row as PageChangeRow) ?? null;
  }

  async add(
    opportunityId: string,
    c: BetChange & { before: OnePage },
    userId: number,
    status: 'waiting' | 'accepted',
  ) {
    return this.db.transaction(async (m) => {
      // The PRD's own row, so two changes sent at once never both wait.
      await m.query(
        `SELECT 1 FROM "product_hub_opportunities" WHERE "id" = $1 FOR UPDATE`,
        [opportunityId],
      );
      await m.query(
        `UPDATE "product_hub_page_changes" SET "status" = 'withdrawn', "decidedAt" = now()
          WHERE "opportunityId" = $1 AND "status" = 'waiting'`,
        [opportunityId],
      );
      const [row] = await m.query(
        `INSERT INTO "product_hub_page_changes"
           ("opportunityId", "before", "page", "changed", "why", "status", "askedBy", "askedAt", "decidedBy", "decidedAt")
         VALUES ($1, $2::jsonb, $3::jsonb, $4::text[], $5, $6::varchar, $7::int, clock_timestamp(),
                 CASE WHEN $6::varchar = 'accepted' THEN $7::int END,
                 CASE WHEN $6::varchar = 'accepted' THEN clock_timestamp() END)
         RETURNING "id"`,
        [
          opportunityId,
          JSON.stringify(c.before),
          JSON.stringify(c.page),
          c.changed,
          c.why,
          status,
          userId,
        ],
      );
      return row.id as string;
    });
  }

  async decide(
    id: string,
    d: { yes: boolean; userId: number; comment: string | null },
  ) {
    const out = await this.db.query(
      `UPDATE "product_hub_page_changes" c
          SET "status" = $2, "decidedBy" = $3, "decidedAt" = now(), "comment" = $4
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
        WHERE c."id" = $1 AND c."status" = 'waiting' AND o."id" = c."opportunityId" AND ${STILL_BUILDING}
        RETURNING c."id"`,
      [id, d.yes ? 'accepted' : 'rejected', d.userId, d.comment],
    );
    return rowsOf(out).length > 0;
  }

  async takeBack(opportunityId: string) {
    const out = await this.db.query(
      `UPDATE "product_hub_page_changes" SET "status" = 'withdrawn', "decidedAt" = now()
        WHERE "opportunityId" = $1 AND "status" = 'waiting' RETURNING "id"`,
      [opportunityId],
    );
    return rowsOf(out).length > 0;
  }

  async notify(row: PageChangeRow, actorUserId: number, text: string) {
    await this.db.query(
      `INSERT INTO "product_hub_notifications"
         ("userId", "kind", "ideaId", "actorUserId", "opportunityId", "text")
       VALUES ($1, 'bet_change', $2, $3, $4, $5)`,
      [row.askedBy, row.ideaId, actorUserId, row.opportunityId, text],
    );
  }
}
