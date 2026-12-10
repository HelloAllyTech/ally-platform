import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: a section the idea's type marks optional can now be added ("Add requirements & scope"
 * on the PRD), which makes it needed. The idea pieces' `needed` CHECK allowed an optional piece only
 * with `needed = false`; it now allows `true` too. Required and required-if-UI are unchanged.
 *
 * Additive only: one widened CHECK on a Hub table; no data changes. `down` first resets any added
 * optional piece to not needed, then narrows the CHECK back.
 */
export class WidenProductHubOptionalNeeded1994920000000 implements MigrationInterface {
  name = 'WidenProductHubOptionalNeeded1994920000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_idea_pieces" DROP CONSTRAINT IF EXISTS "CHK_product_hub_idea_pieces_needed"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_idea_pieces" ADD CONSTRAINT "CHK_product_hub_idea_pieces_needed" CHECK (
        ("requirement" = 'required' AND "needed" IS TRUE)
        OR ("requirement" = 'optional' AND "needed" IS NOT NULL)
        OR "requirement" = 'required_if_ui')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "product_hub_idea_pieces" SET "needed" = FALSE WHERE "requirement" = 'optional' AND "needed" IS TRUE`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_idea_pieces" DROP CONSTRAINT IF EXISTS "CHK_product_hub_idea_pieces_needed"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_idea_pieces" ADD CONSTRAINT "CHK_product_hub_idea_pieces_needed" CHECK (
        ("requirement" = 'required' AND "needed" IS TRUE)
        OR ("requirement" = 'optional' AND "needed" IS FALSE)
        OR "requirement" = 'required_if_ui')
    `);
  }
}
