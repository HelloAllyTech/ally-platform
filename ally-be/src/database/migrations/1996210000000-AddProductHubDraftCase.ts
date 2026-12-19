import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub piece 12 (12-18): a generated draft answers the Opportunity case piece's criteria,
 * as a manual idea does, and picks an idea type. Two nullable columns on
 * `product_hub_generated_drafts`, so accept can pin the type's pieces and write the answers as
 * evidence on the criteria version the draft answered:
 *  - `typeId` (FK `product_hub_types` SET NULL);
 *  - `caseCriteriaSetId` (FK `product_hub_criteria_sets` SET NULL).
 * Additive: older drafts keep both NULL and are accepted as before.
 */
export class AddProductHubDraftCase1996210000000 implements MigrationInterface {
  name = 'AddProductHubDraftCase1996210000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "typeId" uuid NULL
          REFERENCES "product_hub_types"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "caseCriteriaSetId" uuid NULL
          REFERENCES "product_hub_criteria_sets"("id") ON DELETE SET NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts"
        DROP COLUMN IF EXISTS "caseCriteriaSetId",
        DROP COLUMN IF EXISTS "typeId"`);
  }
}
