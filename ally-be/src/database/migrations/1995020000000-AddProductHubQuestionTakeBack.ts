import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10m: the idea's owner may take back a check that was asked twice and still
 * waits ("Answer it myself"), when nobody else can take it. The take-back is a move of its last
 * card, so the question moves' kind CHECK gains `take_back`.
 *
 * Additive only: one widened CHECK on a Hub table. No `roadmap_*` table and nothing outside the
 * Hub is touched. `down` removes the `take_back` moves and narrows the CHECK back.
 */
export class AddProductHubQuestionTakeBack1995020000000 implements MigrationInterface {
  name = 'AddProductHubQuestionTakeBack1995020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_question_moves" DROP CONSTRAINT IF EXISTS "CHK_product_hub_question_moves_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_question_moves" ADD CONSTRAINT "CHK_product_hub_question_moves_kind"
        CHECK ("kind" IN ('pass', 'pass_on', 'send_back', 'answered', 'not_sure', 'skipped', 'withdrawn', 'take_back'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_question_moves" WHERE "kind" = 'take_back'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_question_moves" DROP CONSTRAINT IF EXISTS "CHK_product_hub_question_moves_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_question_moves" ADD CONSTRAINT "CHK_product_hub_question_moves_kind"
        CHECK ("kind" IN ('pass', 'pass_on', 'send_back', 'answered', 'not_sure', 'skipped', 'withdrawn'))
    `);
  }
}
