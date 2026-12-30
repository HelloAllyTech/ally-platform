import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import {
  WATCH,
  type NewWatchItem,
  type WatchChange,
  type WatchKind,
} from './watch.rules';

export interface WatchItemRow extends NewWatchItem {
  id: string;
  kind: WatchKind;
  byAgent: boolean;
  addedByName: string | null;
  checkedAt: Date | null;
}
export interface WatchFindingRow {
  id: string;
  itemId: string;
  kind: 'change' | 'dive';
  status: 'waiting' | 'working' | 'done' | 'failed';
  day: string | null;
  big: boolean;
  question: string | null;
  text: string;
  sources: { url: string; title: string }[];
  askedByName: string | null;
  createdAt: Date;
}
export interface WatchDive {
  id: string;
  question: string;
  name: string;
  url: string | null;
}

export interface WatchStorePort {
  items(): Promise<WatchItemRow[]>;
  /** The newest of each, for the page. */
  findings(): Promise<WatchFindingRow[]>;
  /** Every name there ever was, the ones taken off too. */
  names(): Promise<string[]>;
  /** Null when it is on the list already. */
  add(
    item: NewWatchItem,
    by: number | null,
    byAgent?: boolean,
  ): Promise<string | null>;
  remove(id: string): Promise<boolean>;
  /** Takes up to `limit` that are due, so no other server checks them too. */
  claimDue(now: Date, limit: number): Promise<WatchItemRow[]>;
  known(itemId: string): Promise<string[]>;
  checked(itemId: string, now: Date, changes: WatchChange[]): Promise<void>;
  checkFailed(itemId: string, now: Date): Promise<void>;
  /** True once every `SUGGEST_DAYS`, for one server. */
  claimSuggestion(now: Date): Promise<boolean>;
  /** Null when there is no such item, or one look is already going. */
  askDive(
    itemId: string,
    question: string,
    by: number | null,
  ): Promise<string | null>;
  ownDivesSince(since: Date): Promise<number>;
  claimDive(now: Date, id?: string): Promise<WatchDive | null>;
  finishDive(
    id: string,
    r: { text: string; sources: { url: string; title: string }[] } | null,
  ): Promise<void>;
}
export const WATCH_STORE = Symbol('WATCH_STORE');

const after = (now: Date, minutes: number) => new Date(+now + minutes * 60_000);
const DAY = 24 * 60;

@Injectable()
export class WatchStore implements WatchStorePort {
  constructor(private readonly db: DataSource) {}

  items(): Promise<WatchItemRow[]> {
    return this.db.query(
      `SELECT i."id", i."name", i."kind", i."url", i."why", i."byAgent", i."checkedAt",
              u."name" AS "addedByName"
         FROM "product_hub_watch_items" i
         LEFT JOIN "users" u ON u."id" = i."addedBy"
        WHERE i."removedAt" IS NULL ORDER BY lower(i."name")`,
    );
  }

  findings(): Promise<WatchFindingRow[]> {
    return this.db.query(
      `SELECT f."id", f."itemId", f."kind", f."status", to_char(f."day", 'YYYY-MM-DD') AS "day",
              f."big", f."question", f."text", f."sources", f."createdAt", u."name" AS "askedByName"
         FROM (SELECT x.*, row_number() OVER (
                        PARTITION BY x."itemId", x."kind"
                        ORDER BY COALESCE(x."day", x."createdAt"::date) DESC, x."createdAt" DESC) AS "n"
                 FROM "product_hub_watch_findings" x
                 JOIN "product_hub_watch_items" i ON i."id" = x."itemId" AND i."removedAt" IS NULL) f
         LEFT JOIN "users" u ON u."id" = f."askedBy"
        WHERE f."n" <= CASE f."kind" WHEN 'change' THEN $1::int ELSE $2::int END
        ORDER BY f."n"`,
      [WATCH.CHANGES_SHOWN, WATCH.DIVES_SHOWN],
    );
  }

  async names(): Promise<string[]> {
    const rows: { name: string }[] = await this.db.query(
      `SELECT DISTINCT "name" FROM "product_hub_watch_items" ORDER BY "name"`,
    );
    return rows.map((r) => r.name);
  }

  async add(item: NewWatchItem, by: number | null, byAgent = false) {
    const rows = returnedRows<{ id: string }>(
      await this.db.query(
        `INSERT INTO "product_hub_watch_items" ("name", "kind", "url", "why", "addedBy", "byAgent")
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (lower("name")) WHERE "removedAt" IS NULL DO NOTHING RETURNING "id"`,
        [item.name, item.kind, item.url, item.why, by, byAgent],
      ),
    );
    return rows[0]?.id ?? null;
  }

  async remove(id: string) {
    const out = await this.db.query(
      `UPDATE "product_hub_watch_items" SET "removedAt" = now()
        WHERE "id" = $1 AND "removedAt" IS NULL RETURNING "id"`,
      [id],
    );
    return returnedRows(out).length > 0;
  }

  async claimDue(now: Date, limit: number) {
    return returnedRows<WatchItemRow>(
      await this.db.query(
        `UPDATE "product_hub_watch_items" SET "nextCheckAt" = $2
          WHERE "id" IN (SELECT "id" FROM "product_hub_watch_items"
                          WHERE "removedAt" IS NULL AND "nextCheckAt" <= $1
                          ORDER BY "nextCheckAt" LIMIT $3 FOR UPDATE SKIP LOCKED)
          RETURNING "id", "name", "kind", "url", "why", "byAgent", "checkedAt"`,
        [now, after(now, WATCH.CLAIM_MINUTES), limit],
      ),
    );
  }

  async known(itemId: string): Promise<string[]> {
    const rows: { text: string }[] = await this.db.query(
      `SELECT "text" FROM "product_hub_watch_findings"
        WHERE "itemId" = $1 AND "kind" = 'change' ORDER BY "day" DESC LIMIT 40`,
      [itemId],
    );
    return rows.map((r) => r.text);
  }

  async checked(itemId: string, now: Date, changes: WatchChange[]) {
    await this.db.transaction(async (m) => {
      for (const c of changes)
        await m.query(
          `INSERT INTO "product_hub_watch_findings" ("itemId", "kind", "day", "big", "text", "sources")
           VALUES ($1, 'change', $2::date, $3, $4, $5::jsonb)`,
          [itemId, c.day, c.big, c.text, JSON.stringify([c.source])],
        );
      await m.query(
        `UPDATE "product_hub_watch_items" SET "checkedAt" = $2, "nextCheckAt" = $3 WHERE "id" = $1`,
        [itemId, now, after(now, WATCH.CHECK_DAYS * DAY)],
      );
    });
  }

  async checkFailed(itemId: string, now: Date) {
    await this.db.query(
      `UPDATE "product_hub_watch_items" SET "nextCheckAt" = $2 WHERE "id" = $1`,
      [itemId, after(now, WATCH.RETRY_DAYS * DAY)],
    );
  }

  async claimSuggestion(now: Date) {
    const out = await this.db.query(
      `UPDATE "product_hub_settings" SET "watchSuggestAt" = $2
        WHERE "id" = 1 AND ("watchSuggestAt" IS NULL OR "watchSuggestAt" <= $1) RETURNING "id"`,
      [now, after(now, WATCH.SUGGEST_DAYS * DAY)],
    );
    return returnedRows(out).length > 0;
  }

  async askDive(itemId: string, question: string, by: number | null) {
    const rows = returnedRows<{ id: string }>(
      await this.db.query(
        `INSERT INTO "product_hub_watch_findings" ("itemId", "kind", "status", "question", "askedBy")
         SELECT i."id", 'dive', 'waiting', $2, $3::int FROM "product_hub_watch_items" i
          WHERE i."id" = $1 AND i."removedAt" IS NULL
         ON CONFLICT ("itemId") WHERE "status" IN ('waiting', 'working') DO NOTHING
         RETURNING "id"`,
        [itemId, question, by],
      ),
    );
    return rows[0]?.id ?? null;
  }

  async ownDivesSince(since: Date) {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_watch_findings"
        WHERE "kind" = 'dive' AND "askedBy" IS NULL AND "createdAt" >= $1`,
      [since],
    );
    return row.n as number;
  }

  async claimDive(now: Date, id?: string) {
    const [row] = returnedRows<WatchDive>(
      await this.db.query(
        `UPDATE "product_hub_watch_findings" f SET "status" = 'working', "startedAt" = $1
           FROM "product_hub_watch_items" i
          WHERE i."id" = f."itemId" AND f."id" IN (
                SELECT x."id" FROM "product_hub_watch_findings" x
                 WHERE x."kind" = 'dive' AND ($3::uuid IS NULL OR x."id" = $3::uuid)
                   AND (x."status" = 'waiting'
                     OR (x."status" = 'working' AND x."startedAt" <= $2))
                 ORDER BY x."createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING f."id", f."question", i."name", i."url"`,
        [now, after(now, -WATCH.CLAIM_MINUTES), id ?? null],
      ),
    );
    return row ?? null;
  }

  async finishDive(
    id: string,
    r: { text: string; sources: { url: string; title: string }[] } | null,
  ) {
    await this.db.query(
      `UPDATE "product_hub_watch_findings"
          SET "status" = $2, "text" = $3, "sources" = $4::jsonb WHERE "id" = $1`,
      [
        id,
        r ? 'done' : 'failed',
        r?.text ?? '',
        JSON.stringify(r?.sources ?? []),
      ],
    );
  }
}
