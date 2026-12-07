import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `custom_field_definitions.required`: an org can require an answer to a field
 * (e.g. a Yes/No risk question) before a session's summary or a new note is
 * finished. Defaults to false, so no existing field changes behaviour.
 *
 * Why: until 2026-11-13 the web summary showed an unanswered Yes/No field as
 * "No", so counsellors left it untouched and nothing was saved — about 80% of
 * one org's sessions have no answer to its running-away risk question.
 */
export class AddRequiredToCustomFieldDefinitions1994540000000 implements MigrationInterface {
  name = 'AddRequiredToCustomFieldDefinitions1994540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "custom_field_definitions" ADD COLUMN IF NOT EXISTS "required" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "custom_field_definitions" DROP COLUMN IF EXISTS "required"`,
    );
  }
}
