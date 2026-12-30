import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-30 (owner), additive only: the organisations and places outside Ally the Hub agent keeps an eye
 * on, what changed there, and what it found when it looked closer.
 */
export class AddProductHubWatchList1996752500000 implements MigrationInterface {
  name = 'AddProductHubWatchList1996752500000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_watch_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(120) NOT NULL,
        "kind" varchar(12) NOT NULL,
        "url" varchar(300),
        "why" varchar(300) NOT NULL DEFAULT '',
        "addedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "byAgent" boolean NOT NULL DEFAULT false,
        "checkedAt" timestamptz,
        "nextCheckAt" timestamptz NOT NULL DEFAULT now(),
        "removedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_watch_items" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_watch_items_kind"
          CHECK ("kind" IN ('competitor', 'partner', 'target', 'place'))
      )`);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_watch_items_name"
        ON "product_hub_watch_items" (lower("name")) WHERE "removedAt" IS NULL`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_watch_findings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "itemId" uuid NOT NULL REFERENCES "product_hub_watch_items"("id") ON DELETE CASCADE,
        "kind" varchar(8) NOT NULL,
        "status" varchar(8) NOT NULL DEFAULT 'done',
        "day" date,
        "big" boolean NOT NULL DEFAULT false,
        "question" varchar(300),
        "text" text NOT NULL DEFAULT '',
        "sources" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "askedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "startedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_watch_findings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_watch_findings_kind" CHECK ("kind" IN ('change', 'dive')),
        CONSTRAINT "CHK_product_hub_watch_findings_status"
          CHECK ("status" IN ('waiting', 'working', 'done', 'failed'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_watch_findings_item"
        ON "product_hub_watch_findings" ("itemId", "createdAt")`);
    // One look at a time for each.
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_watch_findings_open"
        ON "product_hub_watch_findings" ("itemId") WHERE "status" IN ('waiting', 'working')`);
    await q.query(
      `ALTER TABLE "product_hub_settings" ADD COLUMN IF NOT EXISTS "watchSuggestAt" timestamptz`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "watchSuggestAt"`,
    );
    await q.query(`DROP TABLE IF EXISTS "product_hub_watch_findings"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_watch_items"`);
  }
}
