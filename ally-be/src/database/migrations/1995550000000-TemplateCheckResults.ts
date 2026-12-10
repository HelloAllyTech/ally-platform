import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots phase 4: a template draft's safety check.
 *
 * ## assistant_templates.check_results
 *
 * The draft's last safety check: the crisis suite asked, in every language it covers, on a test
 * bot answering with the draft's instructions, pack, hand-over and memory. Holds the state
 * (running, done, error), the test bot, a hash of the manifest it ran on, and each language's
 * result. Publishing a draft needs a check that passed on the same content, so an edit after the
 * check means running it again. NULL until a check is started; published rows keep the check they
 * passed.
 */
export class TemplateCheckResults1995550000000 implements MigrationInterface {
  name = 'TemplateCheckResults1995550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assistant_templates" ADD COLUMN IF NOT EXISTS "check_results" jsonb NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assistant_templates" DROP COLUMN IF EXISTS "check_results"`,
    );
  }
}
