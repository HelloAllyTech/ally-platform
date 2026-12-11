import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, board I (research you can watch):
 *
 *  - `product_hub_interview_runs.researchSteps`: one plain line per research step, written by code
 *    as each tool call of the run starts and ends (counts, item codes and page titles only). The
 *    idea page and Home show them live while the run works, and as its trail once it's done.
 *
 * Additive only: one nullable column, no default, on a Hub table. No existing row is read or
 * changed; runs from before it read as having no steps. `down` drops it.
 */
export class AddProductHubResearchSteps1995600000000 implements MigrationInterface {
  name = 'AddProductHubResearchSteps1995600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" ADD COLUMN IF NOT EXISTS "researchSteps" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" DROP COLUMN IF EXISTS "researchSteps"`,
    );
  }
}
