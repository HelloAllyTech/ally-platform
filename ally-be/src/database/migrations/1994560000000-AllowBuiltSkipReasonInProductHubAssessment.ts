import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 03: built or released items land as Opportunities by rule and are no longer
 * graded, so `skipReason` gains `built`. Widens a CHECK constraint only; no data changes.
 */
export class AllowBuiltSkipReasonInProductHubAssessment1994560000000 implements MigrationInterface {
  name = 'AllowBuiltSkipReasonInProductHubAssessment1994560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_assessment_items" DROP CONSTRAINT IF EXISTS "CHK_product_hub_assessment_items_skip"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_assessment_items" ADD CONSTRAINT "CHK_product_hub_assessment_items_skip"
         CHECK ("skipReason" IS NULL OR "skipReason" IN
           ('note', 'built', 'end_person_text', 'not_reached', 'grading_failed'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The old constraint has no `built`: such items read as "not reached", which is still true.
    await queryRunner.query(
      `UPDATE "product_hub_assessment_items" SET "skipReason" = 'not_reached' WHERE "skipReason" = 'built'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_assessment_items" DROP CONSTRAINT IF EXISTS "CHK_product_hub_assessment_items_skip"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_assessment_items" ADD CONSTRAINT "CHK_product_hub_assessment_items_skip"
         CHECK ("skipReason" IS NULL OR "skipReason" IN
           ('note', 'end_person_text', 'not_reached', 'grading_failed'))`,
    );
  }
}
