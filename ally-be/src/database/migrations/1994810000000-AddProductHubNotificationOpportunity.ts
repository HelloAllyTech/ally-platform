import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: a Hub update names the exact Opportunity it is about.
 *
 * `product_hub_notifications` gains a nullable `opportunityId` (FK `product_hub_opportunities`,
 * ON DELETE SET NULL). The Opportunity updates (`opportunity`, `leading`, `choose_leader`) set it,
 * so Needs you links to that Opportunity by id rather than by its idea: one idea may later become
 * several Opportunities. Rows written before this have it null; Needs you then reads the code from
 * the update's text, as before.
 *
 * Additive only: one nullable column and its index on a Hub table. No `roadmap_*` table and
 * nothing outside the Hub is touched. `down` drops the index and the column.
 */
export class AddProductHubNotificationOpportunity1994810000000 implements MigrationInterface {
  name = 'AddProductHubNotificationOpportunity1994810000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications"
        ADD COLUMN IF NOT EXISTS "opportunityId" uuid NULL
          REFERENCES "product_hub_opportunities"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_notifications_opportunity"
        ON "product_hub_notifications" ("opportunityId")
        WHERE "opportunityId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_product_hub_notifications_opportunity"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP COLUMN IF EXISTS "opportunityId"`,
    );
  }
}
