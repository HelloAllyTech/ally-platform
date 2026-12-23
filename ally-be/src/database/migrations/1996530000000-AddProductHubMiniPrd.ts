import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The mini PRD a product owner reads before accepting a Hub agent's draft (12-23, owner), additive
 * only: user stories, what Ally already has and what is left out. Null on earlier drafts.
 */
export class AddProductHubMiniPrd1996530000000 implements MigrationInterface {
  name = 'AddProductHubMiniPrd1996530000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_generated_drafts" ADD COLUMN IF NOT EXISTS "miniPrd" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_generated_drafts" DROP COLUMN IF EXISTS "miniPrd"`,
    );
  }
}
