import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Strategy Agent chunk 19: every question card also teaches the owner something. The insight is
 * stored with the card as JSON; older cards keep null. Adds one nullable column; no data changes.
 */
export class AddInsightToStrategyQuestions1994570000000 implements MigrationInterface {
  name = 'AddInsightToStrategyQuestions1994570000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "strategy_questions" ADD COLUMN IF NOT EXISTS "insight" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "strategy_questions" DROP COLUMN IF EXISTS "insight"`,
    );
  }
}
