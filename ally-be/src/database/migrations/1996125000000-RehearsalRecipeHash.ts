import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FX17 A (T17-1): a dress rehearsal no longer converts in the same request. Conversion is its own
 * step on a finished run (`POST …/rehearsal/:runId/convert`), so it must know whether a bot's
 * recipe changed between the run and the conversion: the run's verdict holds only for the recipe
 * it rehearsed.
 *
 * - `chatbot_recipe_rehearsals.recipe_hash`: sha256 of the bot's recipe as the run read it. A
 *   conversion refuses a bot whose recipe hashes differently now (`changed_since_run`). Older rows
 *   have NULL and can't be converted from; run the rehearsal again.
 *
 * Additive only; no row is changed. `down` drops the column.
 */
export class RehearsalRecipeHash1996125000000 implements MigrationInterface {
  name = 'RehearsalRecipeHash1996125000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_recipe_rehearsals" ADD COLUMN IF NOT EXISTS "recipe_hash" character varying(64) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_recipe_rehearsals" DROP COLUMN IF EXISTS "recipe_hash"`,
    );
  }
}
