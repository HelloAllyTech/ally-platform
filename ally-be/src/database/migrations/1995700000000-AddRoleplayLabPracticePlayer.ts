import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab practice players (ally-ai-learn ING-027): AI counselors that play a Lab roleplay
 * by text, so a roleplay gets runs before staff play it.
 *
 *  - `roleplay_lab_runs.practice_player`  the player's key (`listener`, `fixer`, …) for a run an
 *                                         AI played; null when a person played. Stats and searches
 *                                         count only people's runs unless asked for practice runs.
 *  - index (`roleplay_code`, `practice_player`)  the stats and the run lists filter on both.
 *
 * Existing runs were all played by people, so null is right for every one of them.
 */
export class AddRoleplayLabPracticePlayer1995700000000 implements MigrationInterface {
  name = 'AddRoleplayLabPracticePlayer1995700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "practice_player" varchar(32)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_runs_code_player" ON "roleplay_lab_runs" ("roleplay_code", "practice_player")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_roleplay_lab_runs_code_player"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "practice_player"`,
    );
  }
}
