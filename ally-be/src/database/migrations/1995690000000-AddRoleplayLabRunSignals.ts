import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab run signals (ally-ai-learn/docs/roleplay-lab.md → Learning from runs).
 *
 *  - `roleplay_lab_runs.signals`  a few numbers the worker sends with a run's log, in one shape
 *                                 for every roleplay: turns, reply times, how far the character
 *                                 got, what the counselor did, each shared ingredient's events,
 *                                 and the ingredients pinned. Summed by the Lab MCP's stats tools.
 *                                 Null for older runs and runs without a log. No names, no words
 *                                 from the conversation.
 */
export class AddRoleplayLabRunSignals1995690000000 implements MigrationInterface {
  name = 'AddRoleplayLabRunSignals1995690000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "signals" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "signals"`,
    );
  }
}
