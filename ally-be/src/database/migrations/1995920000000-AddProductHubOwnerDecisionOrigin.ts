import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, 12-15 (plan.md HP11, hand-off to the weekly Opportunity generator): a product
 * owner decision is about either a person's idea (`origin = 'manual'`, `ideaId`) or a draft the
 * Hub agent wrote (`origin = 'agent'`, `generatedDraftId`). Additive (CONTEXT rule 8): two new
 * columns, `ideaId` loses NOT NULL, and a CHECK ties each origin to its subject. No FK on
 * `generatedDraftId` yet: `product_hub_generated_drafts` comes with the generator.
 */
export class AddProductHubOwnerDecisionOrigin1995920000000 implements MigrationInterface {
  name = 'AddProductHubOwnerDecisionOrigin1995920000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions"
        ADD COLUMN IF NOT EXISTS "origin" varchar(10) NOT NULL DEFAULT 'manual',
        ADD COLUMN IF NOT EXISTS "generatedDraftId" uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions" ALTER COLUMN "ideaId" DROP NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions"
        DROP CONSTRAINT IF EXISTS "chk_product_hub_owner_decisions_subject"
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions"
        ADD CONSTRAINT "chk_product_hub_owner_decisions_subject" CHECK (
          ("origin" = 'manual' AND "ideaId" IS NOT NULL AND "generatedDraftId" IS NULL)
          OR ("origin" = 'agent' AND "generatedDraftId" IS NOT NULL AND "ideaId" IS NULL)
        )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_owner_decisions_waiting_draft"
        ON "product_hub_owner_decisions" ("generatedDraftId") WHERE "status" = 'waiting'
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_owner_decisions_rejected"
        ON "product_hub_owner_decisions" ("decidedAt") WHERE "status" = 'rejected'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_product_hub_owner_decisions_rejected"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_product_hub_owner_decisions_waiting_draft"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions"
        DROP CONSTRAINT IF EXISTS "chk_product_hub_owner_decisions_subject"
    `);
    // Agent rows have no idea; they cannot survive the column going NOT NULL again.
    await queryRunner.query(
      `DELETE FROM "product_hub_owner_decisions" WHERE "ideaId" IS NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions" ALTER COLUMN "ideaId" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_owner_decisions"
        DROP COLUMN IF EXISTS "generatedDraftId",
        DROP COLUMN IF EXISTS "origin"
    `);
  }
}
