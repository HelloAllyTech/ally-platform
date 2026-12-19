import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH5 (Step 0 answer, 18 Dec): the person's language on each call-log row, beside the bot's.
 * Nullable: the hourly linker fills it for a reply's calls from the message that led to it (a
 * language code only, never text). Rows from before stay null; readers fall back to the bot's.
 */
export class ModelCallPersonLanguage1996270000000 implements MigrationInterface {
  name = 'ModelCallPersonLanguage1996270000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" ADD COLUMN IF NOT EXISTS "person_language" varchar(16) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP COLUMN IF EXISTS "person_language"`,
    );
  }
}
