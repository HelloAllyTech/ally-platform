import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots plan, phase 2: a check-up run says which version it asked. `live` (every run so far)
 * asked the bot people get now; `working` asked a live bot's working copy through the test
 * override, so its changes are proved without writing the live bot.
 */
export class CheckupRunVersion1995010000000 implements MigrationInterface {
  name = 'CheckupRunVersion1995010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_checkup_runs" ADD COLUMN IF NOT EXISTS "version" varchar(8) NOT NULL DEFAULT 'live'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_checkup_runs" DROP COLUMN IF EXISTS "version"`,
    );
  }
}
