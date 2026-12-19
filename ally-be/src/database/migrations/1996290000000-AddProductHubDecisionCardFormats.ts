import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub decision cards (docs/product-hub/decisions-inbox-plan.md, Strategy slice): a card has a
 * `format` (single choice, pick several, rank, scale, allocate), its settings, and an optional
 * "Not sure" answer; the recommendation is optional (owner, 2026-12-19).
 *
 * Additive only on the Hub's own table, which no agent writes to yet. `down` puts the two NOT NULLs
 * back only when no row lacks a recommendation.
 */
export class AddProductHubDecisionCardFormats1996290000000 implements MigrationInterface {
  name = 'AddProductHubDecisionCardFormats1996290000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_decision_cards"
        ADD COLUMN IF NOT EXISTS "format" varchar(20) NOT NULL DEFAULT 'pick_one',
        ADD COLUMN IF NOT EXISTS "formatConfig" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "allowNotSure" boolean NOT NULL DEFAULT false,
        ALTER COLUMN "recommendedKey" DROP NOT NULL,
        ALTER COLUMN "recommendedReason" DROP NOT NULL`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_decision_cards"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_decision_cards_format",
        ADD CONSTRAINT "CHK_product_hub_decision_cards_format"
          CHECK ("format" IN ('pick_one', 'yes_no', 'this_vs_that', 'pick_several', 'rank',
                              'scale', 'allocate'))`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_decision_cards" DROP CONSTRAINT IF EXISTS "CHK_product_hub_decision_cards_format"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_decision_cards"
        DROP COLUMN IF EXISTS "format",
        DROP COLUMN IF EXISTS "formatConfig",
        DROP COLUMN IF EXISTS "allowNotSure"`);
  }
}
