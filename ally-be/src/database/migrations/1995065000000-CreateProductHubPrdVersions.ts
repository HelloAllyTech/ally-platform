import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10p, the PRD as a written document:
 *
 *  - `product_hub_prd_versions`: one row per pass of the PRD writer for an idea. A pass is
 *    `writing` (at most one an idea at a time, by a partial unique index), then `written` with
 *    the idea's next version number, or `failed`. A written row is one version of the document:
 *    its sections and their sources (`body`), the locked pieces it was written from (`basis`),
 *    what started it, and the pass's model, tokens and cost. A person's edit of a section is a
 *    version too (`author` = 'person', `authorUserId`, `changeSummary`), as Builder keeps a
 *    snapshot per PRD edit with its author and summary (`builder_prd_versions`).
 *
 * Additive only: a new Hub table. No existing table or row changes. `down` drops it.
 */
export class CreateProductHubPrdVersions1995065000000 implements MigrationInterface {
  name = 'CreateProductHubPrdVersions1995065000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_prd_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL,
        "version" integer,
        "status" varchar(10) NOT NULL DEFAULT 'writing',
        "trigger" varchar(16) NOT NULL,
        "triggerPieces" text[] NOT NULL DEFAULT '{}',
        "label" varchar(160) NOT NULL DEFAULT '',
        "basis" jsonb NOT NULL DEFAULT '{}',
        "sectionsWritten" text[] NOT NULL DEFAULT '{}',
        "body" jsonb,
        "dropped" jsonb,
        "model" varchar(80),
        "calls" integer NOT NULL DEFAULT 0,
        "inputTokens" integer NOT NULL DEFAULT 0,
        "outputTokens" integer NOT NULL DEFAULT 0,
        "costUsd" numeric(10,6) NOT NULL DEFAULT 0,
        "error" text,
        "startedByUserId" integer,
        "author" varchar(10) NOT NULL DEFAULT 'hub',
        "authorUserId" integer,
        "changeSummary" varchar(200),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "writtenAt" timestamptz,
        CONSTRAINT "PK_product_hub_prd_versions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_product_hub_prd_versions_idea" FOREIGN KEY ("ideaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_product_hub_prd_versions_status"
          CHECK ("status" IN ('writing', 'written', 'failed')),
        CONSTRAINT "CHK_product_hub_prd_versions_trigger"
          CHECK ("trigger" IN ('locked', 'relocked', 'first_open', 'retry', 'corrected', 'edited', 'reviewed')),
        CONSTRAINT "CHK_product_hub_prd_versions_author"
          CHECK ("author" IN ('hub', 'person')),
        CONSTRAINT "FK_product_hub_prd_versions_author" FOREIGN KEY ("authorUserId")
          REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_prd_versions_idea" ON "product_hub_prd_versions" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_prd_versions_number" ON "product_hub_prd_versions" ("ideaId", "version") WHERE "version" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_prd_versions_writing" ON "product_hub_prd_versions" ("ideaId") WHERE "status" = 'writing'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_prd_versions"`);
  }
}
