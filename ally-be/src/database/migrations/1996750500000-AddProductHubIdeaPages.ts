import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-29 (owner), additive only: a person's PRD goes through the checks the agent's does, before
 * they can submit it.
 *
 *  - `product_hub_idea_pages`: the one page of an idea's PRD and what the checks said of it, one row
 *    a check, so what was read, changed and spent is all kept;
 *  - `product_hub_owner_decisions.ideaPageId`: the page that was sent.
 */
export class AddProductHubIdeaPages1996750500000 implements MigrationInterface {
  name = 'AddProductHubIdeaPages1996750500000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_idea_pages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "prdVersion" integer NOT NULL,
        "editedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "onePage" jsonb,
        "miniPrd" jsonb,
        "status" varchar(8) NOT NULL DEFAULT 'working',
        "passed" boolean NOT NULL DEFAULT false,
        "fault" text,
        "against" text,
        "checks" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "capUsd" double precision NOT NULL DEFAULT 0,
        "costUsd" double precision NOT NULL DEFAULT 0,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "finishedAt" timestamptz,
        CONSTRAINT "PK_product_hub_idea_pages" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_idea_pages_status" CHECK ("status" IN ('working', 'done', 'failed'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_idea_pages_idea"
        ON "product_hub_idea_pages" ("ideaId", "createdAt")`);
    await q.query(`
      ALTER TABLE "product_hub_owner_decisions"
        ADD COLUMN IF NOT EXISTS "ideaPageId" uuid NULL
          REFERENCES "product_hub_idea_pages"("id") ON DELETE SET NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_owner_decisions" DROP COLUMN IF EXISTS "ideaPageId"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_idea_pages"`);
  }
}
