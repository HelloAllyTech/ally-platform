import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 04 (docs/product-hub/chunks/chunk-04.md): ideas and notes captured on Hub
 * Home, and the links between them. Additive only: no existing table, column, constraint or grant
 * changes, and nothing is seeded. Foreign keys point at `users`, `product_hub_types` and the new
 * tables only. Every CHECK's values are also in src/product-hub/capture/capture.constants.ts.
 */
export class CreateProductHubIdeas1994540000000 implements MigrationInterface {
  name = 'CreateProductHubIdeas1994540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_ideas" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(10) NOT NULL,
        "status" varchar(30),
        "words" text NOT NULL,
        "source" varchar(10) NOT NULL,
        "title" varchar(120) NOT NULL,
        "typeId" uuid,
        "area" varchar(80),
        "understanding" jsonb,
        "ownerUserId" integer NOT NULL,
        "readyForInterviewAt" TIMESTAMP WITH TIME ZONE,
        "archivedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_ideas" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_ideas_kind" CHECK ("kind" IN ('idea', 'note')),
        CONSTRAINT "CHK_product_hub_ideas_status" CHECK (
          ("kind" = 'note' AND "status" IS NULL)
          OR ("kind" = 'idea' AND "status" IN ('new', 'ready_for_interview'))),
        CONSTRAINT "CHK_product_hub_ideas_source" CHECK ("source" IN ('typed', 'spoken')),
        CONSTRAINT "FK_product_hub_ideas_owner" FOREIGN KEY ("ownerUserId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_ideas_type" FOREIGN KEY ("typeId")
          REFERENCES "product_hub_types"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_ideas_owner"
         ON "product_hub_ideas" ("ownerUserId", "kind", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_ideas_created"
         ON "product_hub_ideas" ("createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_idea_links" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL,
        "linkedId" uuid NOT NULL,
        "kind" varchar(20) NOT NULL,
        "createdBy" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_idea_links" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_idea_links" UNIQUE ("ideaId", "linkedId", "kind"),
        CONSTRAINT "CHK_product_hub_idea_links_kind" CHECK ("kind" IN ('evidence')),
        CONSTRAINT "CHK_product_hub_idea_links_self" CHECK ("ideaId" <> "linkedId"),
        CONSTRAINT "FK_product_hub_idea_links_idea" FOREIGN KEY ("ideaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_idea_links_linked" FOREIGN KEY ("linkedId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_idea_links"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_ideas"`);
  }
}
