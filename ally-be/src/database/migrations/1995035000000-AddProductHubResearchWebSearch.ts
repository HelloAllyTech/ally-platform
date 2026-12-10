import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10o, more sources for the interview researcher:
 *
 *  - `product_hub_settings.researchWebSearch`: the Hub setting that lets an interview's deep pass
 *    search the web (at most three searches a run, each billed to the run's cap). On by default;
 *    off, research reads only Ally's own sources.
 *
 * Additive only: one column with a default on a Hub table. No existing row changes. `down` drops it.
 */
export class AddProductHubResearchWebSearch1995035000000 implements MigrationInterface {
  name = 'AddProductHubResearchWebSearch1995035000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" ADD COLUMN IF NOT EXISTS "researchWebSearch" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "researchWebSearch"`,
    );
  }
}
