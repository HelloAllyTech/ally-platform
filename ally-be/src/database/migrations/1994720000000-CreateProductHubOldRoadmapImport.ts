import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10a: the one-way, re-runnable copy of the old Roadmap into the Hub
 * (docs/product-hub/notes/CHUNK-10A-NOTES.md).
 *
 *  - `product_hub_old_roadmap_imports`: one row per old Roadmap item brought over, remembering
 *    its old item id and code, the Hub idea it became, what the copy last wrote (landing, idea
 *    state, text) and the hashes a refresh compares, so a refresh adds, updates or closes only
 *    what changed and re-grades only text that changed.
 *  - `product_hub_old_roadmap_refreshes`: each copy run (the first import and every refresh), its
 *    counts and cost.
 *  - `product_hub_ideas` gains a nullable `oldRoadmapCode`: an idea copied from the old Roadmap
 *    carries its old code, which marks it "From the old Roadmap".
 *
 * Additive only: two new Hub tables and a nullable column on a Hub table. No `roadmap_*` table is
 * referenced or touched (the old item id is kept without a foreign key, so nothing on the old
 * Roadmap depends on the Hub). Every CHECK's values are also in old-roadmap-import.constants.ts.
 * `down` drops what `up` added; ideas already copied stay as ordinary Hub ideas.
 */
export class CreateProductHubOldRoadmapImport1994720000000 implements MigrationInterface {
  name = 'CreateProductHubOldRoadmapImport1994720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" ADD COLUMN IF NOT EXISTS "oldRoadmapCode" varchar(20)`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_old_roadmap_refreshes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "trigger" varchar(10) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'running',
        "startedBy" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "reviewRunId" uuid NULL REFERENCES "product_hub_assessment_runs"("id") ON DELETE SET NULL,
        "model" varchar(120) NULL,
        "capUsd" numeric(10,4) NOT NULL,
        "itemCount" int NOT NULL DEFAULT 0,
        "added" int NOT NULL DEFAULT 0,
        "updated" int NOT NULL DEFAULT 0,
        "closed" int NOT NULL DEFAULT 0,
        "regraded" int NOT NULL DEFAULT 0,
        "reused" int NOT NULL DEFAULT 0,
        "unchanged" int NOT NULL DEFAULT 0,
        "kept" int NOT NULL DEFAULT 0,
        "leftOut" int NOT NULL DEFAULT 0,
        "notReached" int NOT NULL DEFAULT 0,
        "failed" int NOT NULL DEFAULT 0,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "finishedAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_old_roadmap_refreshes_trigger"
          CHECK ("trigger" IN ('manual', 'scheduled')),
        CONSTRAINT "CHK_product_hub_old_roadmap_refreshes_status"
          CHECK ("status" IN ('running', 'done', 'stopped', 'stopped_at_cap', 'interrupted', 'failed'))
      )`);
    // At most one refresh at a time, even across two ally-be instances during a deploy.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_old_roadmap_refreshes_running"
         ON "product_hub_old_roadmap_refreshes" ("status") WHERE "status" = 'running'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_old_roadmap_refreshes_created"
         ON "product_hub_old_roadmap_refreshes" ("createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_old_roadmap_imports" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "oldItemId" uuid NOT NULL,
        "code" varchar(20) NOT NULL,
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "landing" varchar(20) NOT NULL,
        "landedState" varchar(20) NOT NULL,
        "factsHash" varchar(64) NOT NULL,
        "lastTouchedAt" timestamptz NOT NULL,
        "textHash" varchar(64) NOT NULL,
        "gradedHash" varchar(64) NULL,
        "verdicts" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "goneAt" timestamptz NULL,
        "lastRefreshId" uuid NULL REFERENCES "product_hub_old_roadmap_refreshes"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_hub_old_roadmap_imports_item" UNIQUE ("oldItemId"),
        CONSTRAINT "UQ_product_hub_old_roadmap_imports_idea" UNIQUE ("ideaId"),
        CONSTRAINT "CHK_product_hub_old_roadmap_imports_landing"
          CHECK ("landing" IN ('closed', 'not_started', 'opportunity', 'idea')),
        CONSTRAINT "CHK_product_hub_old_roadmap_imports_state"
          CHECK ("landedState" IN ('not_started', 'in_interview', 'opportunity', 'closed'))
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_old_roadmap_imports"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_old_roadmap_refreshes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP COLUMN IF EXISTS "oldRoadmapCode"`,
    );
  }
}
