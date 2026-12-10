import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: a person may add a section the idea's type marks optional ("Add requirements" on
 * the PRD). The piece history records it as an `added` event, so the piece events' kind CHECK
 * gains `added`.
 *
 * Additive only: one widened CHECK on a Hub table. No `roadmap_*` table and nothing outside the
 * Hub is touched. `down` removes the `added` events and narrows the CHECK back.
 */
export class AddProductHubPieceEventAdded1994910000000 implements MigrationInterface {
  name = 'AddProductHubPieceEventAdded1994910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_piece_events" DROP CONSTRAINT IF EXISTS "CHK_product_hub_piece_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_piece_events" ADD CONSTRAINT "CHK_product_hub_piece_events_kind"
        CHECK ("kind" IN ('locked', 'reopened', 'version_moved', 'reopen_proposed', 'added'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_piece_events" WHERE "kind" = 'added'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_piece_events" DROP CONSTRAINT IF EXISTS "CHK_product_hub_piece_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_piece_events" ADD CONSTRAINT "CHK_product_hub_piece_events_kind"
        CHECK ("kind" IN ('locked', 'reopened', 'version_moved', 'reopen_proposed'))
    `);
  }
}
