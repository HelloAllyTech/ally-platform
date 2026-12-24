import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Plans saved from Claude Code (12-23, Sandeep), additive only: a note's `input` (how its words
 * came in) can be `plan`, beside `typed` and `spoken`. A plan is copied in from the private
 * repository's `plans` branch as its author's note, with `sourceRef = 'plan:<path>'` (the column
 * and its unique index are chunk 13g's). No new table, column or index.
 */
export class AddProductHubPlanNotes1996590000000 implements MigrationInterface {
  name = 'AddProductHubPlanNotes1996590000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_notes" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notes_input"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notes" ADD CONSTRAINT "CHK_product_hub_notes_input"
        CHECK ("input" IN ('typed', 'spoken', 'plan'))`);
  }

  public async down(): Promise<void> {
    // The widened input check stays: narrowing would fail on the plans already copied in.
  }
}
