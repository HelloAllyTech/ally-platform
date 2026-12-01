import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The last run of the ten likely questions, kept on the working copy so Edit → Test it shows it
 * when opened (before, the results were gone on reload). One run, replaced by the next; nullable,
 * so nothing changes for a working copy that hasn't run them.
 */
export class BotDraftLikelyLast1992000000000 implements MigrationInterface {
  name = 'BotDraftLikelyLast1992000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bot_drafts ADD COLUMN IF NOT EXISTS likely_last jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bot_drafts DROP COLUMN IF EXISTS likely_last`,
    );
  }
}
