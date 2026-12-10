import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10l, reporting a bug from Home:
 *
 *  - `product_hub_settings.composerReportsBugs`: the Hub setting that lets the front door read a
 *    message as "something's broken" and file it through the same bug-reports service the admin
 *    sidebar's "Report a bug" uses. Off by default; while off the front door reads a message as
 *    an idea, a question or a request, as before.
 *
 * Additive only: one column with a default on a Hub table. No existing row changes. `down` drops it.
 */
export class AddProductHubComposerReportsBugs1995010000000 implements MigrationInterface {
  name = 'AddProductHubComposerReportsBugs1995010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" ADD COLUMN IF NOT EXISTS "composerReportsBugs" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "composerReportsBugs"`,
    );
  }
}
