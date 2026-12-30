import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-29 (owner), additive only: the shelf of three one-page PRDs, each a bet on a metric.
 *
 *  - `product_hub_metrics` and `product_hub_metric_values`: what a PRD may promise to move, and
 *    every value measured, so today's is never the model's own;
 *  - a draft's `onePage`, and `againAt`/`againComment`: when it was sent to be written again, and
 *    what the product owner said;
 *  - `product_hub_draft_talk`: what the product owner asked about a draft or changed in it.
 */
export class AddProductHubShelf1996750000000 implements MigrationInterface {
  name = 'AddProductHubShelf1996750000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_metrics" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(120) NOT NULL,
        "unit" varchar(40) NOT NULL DEFAULT '',
        "direction" varchar(4) NOT NULL DEFAULT 'up',
        "how" varchar(600) NOT NULL DEFAULT '',
        "goalId" varchar(64),
        "archivedAt" timestamptz,
        "createdBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_metrics" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_metrics_direction" CHECK ("direction" IN ('up', 'down'))
      )`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_metric_values" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "metricId" uuid NOT NULL REFERENCES "product_hub_metrics"("id") ON DELETE CASCADE,
        "value" double precision NOT NULL,
        "measuredOn" date NOT NULL,
        "createdBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_metric_values" PRIMARY KEY ("id")
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_metric_values_metric"
        ON "product_hub_metric_values" ("metricId", "measuredOn", "createdAt")`);
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "onePage" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "againAt" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "againComment" varchar(2000) NULL`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_draft_talk" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "draftId" uuid NOT NULL REFERENCES "product_hub_generated_drafts"("id") ON DELETE CASCADE,
        "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "kind" varchar(8) NOT NULL,
        "body" varchar(2000) NOT NULL,
        "status" varchar(8) NOT NULL DEFAULT 'done',
        "reply" text,
        "detail" jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_draft_talk" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_draft_talk_kind" CHECK ("kind" IN ('question', 'edit')),
        CONSTRAINT "CHK_product_hub_draft_talk_status" CHECK ("status" IN ('working', 'done', 'failed'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_draft_talk_draft"
        ON "product_hub_draft_talk" ("draftId", "createdAt")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "product_hub_draft_talk"`);
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        DROP COLUMN IF EXISTS "againComment",
        DROP COLUMN IF EXISTS "againAt",
        DROP COLUMN IF EXISTS "onePage"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_metric_values"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_metrics"`);
  }
}
