import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub revamp R4b: "Accepted for building", a step between To build and Building that the
 * leader sets with "Accept for building". It is one more value a person can set by hand, so the
 * hand-set stage's CHECK widens to allow it.
 *
 * Additive only: one widened CHECK on a Hub table. No data changes, and no old Roadmap table is
 * touched. `down` moves any accepted Opportunity back to worked-out (To build) and narrows it back.
 */
export class AddProductHubAcceptedStage1995640000000 implements MigrationInterface {
  name = 'AddProductHubAcceptedStage1995640000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_stage_override",
        ADD CONSTRAINT "CHK_product_hub_opportunities_stage_override"
        CHECK ("stageOverride" IS NULL OR "stageOverride" IN ('to_build', 'accepted', 'building', 'released'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "product_hub_opportunities" SET "stageOverride" = NULL WHERE "stageOverride" = 'accepted'`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_stage_override",
        ADD CONSTRAINT "CHK_product_hub_opportunities_stage_override"
        CHECK ("stageOverride" IS NULL OR "stageOverride" IN ('to_build', 'building', 'released'))
    `);
  }
}
