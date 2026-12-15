import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, 12-15 (plan.md HP11): a manual Opportunity ends in the product owner's decision.
 * Additive only (CONTEXT rule 8):
 * - `product_hub_owner_decisions`: one row each time an idea is sent to the product owners. The
 *   first owner to decide settles it (`status` leaves `waiting` once, guarded in code and by the
 *   one-waiting-per-idea index). A rejection's feedback stays here as raw material for the later
 *   weekly agent.
 * - `product_hub_draft_changes`: a change the creator (or a product owner) asked for in their own
 *   words while the PRD is a draft; the Hub's reply and which section it rewrote.
 * - `product_hub_settings."decisionOwnerUserIds"`: the product owners who decide. Empty means
 *   the Settings product owner alone, as before.
 */
export class AddProductHubOwnerDecisions1995900000000 implements MigrationInterface {
  name = 'AddProductHubOwnerDecisions1995900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_owner_decisions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "round" int NOT NULL DEFAULT 1,
        "submittedBy" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "submittedAt" timestamptz NOT NULL DEFAULT now(),
        "status" varchar(10) NOT NULL DEFAULT 'waiting'
          CHECK ("status" IN ('waiting', 'accepted', 'rejected', 'withdrawn')),
        "decidedBy" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "decidedAt" timestamptz NULL,
        "assignee" varchar(10) NULL CHECK ("assignee" IN ('person', 'builder')),
        "assigneeUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "assigneeSeenAt" timestamptz NULL,
        "feedback" text NULL,
        "opportunityId" uuid NULL REFERENCES "product_hub_opportunities"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_owner_decisions_waiting"
        ON "product_hub_owner_decisions" ("ideaId") WHERE "status" = 'waiting'
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_owner_decisions_idea"
        ON "product_hub_owner_decisions" ("ideaId", "submittedAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_owner_decisions_status"
        ON "product_hub_owner_decisions" ("status", "submittedAt")
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_draft_changes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "userId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "body" text NOT NULL,
        "status" varchar(10) NOT NULL DEFAULT 'working'
          CHECK ("status" IN ('working', 'applied', 'unchanged', 'failed')),
        "reply" text NULL,
        "section" varchar(40) NULL,
        "heading" varchar(120) NULL,
        "version" int NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_draft_changes_idea"
        ON "product_hub_draft_changes" ("ideaId", "createdAt")
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_settings"
        ADD COLUMN IF NOT EXISTS "decisionOwnerUserIds" int[] NOT NULL DEFAULT '{}'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "decisionOwnerUserIds"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_draft_changes"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_owner_decisions"`,
    );
  }
}
