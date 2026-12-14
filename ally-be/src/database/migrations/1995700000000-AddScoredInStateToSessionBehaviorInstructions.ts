import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Behaviours that count per state (IDEA-0930, 2026-12-14). A roleplay state can list the
 * behaviours that count towards the score while the learner is in it. A detection of any other
 * behaviour still happens and is still recorded, with score 0 and scoredInState = false, so
 * reports can show it as "not scored in this state".
 *
 * NOT NULL DEFAULT true: every existing row was scored, and Postgres fills the default without
 * rewriting the table.
 */
export class AddScoredInStateToSessionBehaviorInstructions1995700000000 implements MigrationInterface {
  name = 'AddScoredInStateToSessionBehaviorInstructions1995700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "scenario_session_behavior_instructions" ADD COLUMN IF NOT EXISTS "scoredInState" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "scenario_session_behavior_instructions" DROP COLUMN IF EXISTS "scoredInState"`,
    );
  }
}
