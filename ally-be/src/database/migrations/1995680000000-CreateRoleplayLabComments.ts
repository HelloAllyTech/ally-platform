import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab transcript comments (ally-ai-learn/docs/roleplay-lab.md → Runs and feedback).
 *
 *  - `roleplay_lab_comments`  a staff comment on words selected in a run's saved conversation:
 *                             line `seq` plus character offsets for where the selection starts
 *                             and ends, the selected words (`quote`, copied by the server), who
 *                             said them, and the comment. Append-only, like feedback.
 *
 * Not multi-tenant: the Lab is staff-only and platform-wide.
 */
export class CreateRoleplayLabComments1995680000000 implements MigrationInterface {
  name = 'CreateRoleplayLabComments1995680000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_comments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "user_id" integer,
        "start_seq" integer NOT NULL,
        "start_offset" integer NOT NULL,
        "end_seq" integer NOT NULL,
        "end_offset" integer NOT NULL,
        "quote" text NOT NULL,
        "speaker" varchar(16) NOT NULL,
        "body" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_comments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_comments_run" FOREIGN KEY ("run_id")
          REFERENCES "roleplay_lab_runs" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_comments_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_comments_speaker"
          CHECK ("speaker" IN ('player', 'character', 'both'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_comments_run" ON "roleplay_lab_comments" ("run_id", "start_seq")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_comments"`);
  }
}
