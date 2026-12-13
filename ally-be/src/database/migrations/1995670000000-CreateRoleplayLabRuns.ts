import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab runs and feedback (ally-ai-learn/docs/roleplay-lab.md → Runs and feedback).
 *
 *  - `roleplay_lab_runs`       one row per play of a Lab roleplay: recorded at start, filled in with
 *                              the worker's log (transcript, activity, report, end) when it ends.
 *                              `run_number` comes from one identity sequence, so `LAB-001-R12` is
 *                              unique on its own.
 *  - `roleplay_lab_feedback`   staff feedback on a run; append-only.
 *  - `roleplay_lab_agent_keys` read-only `rlk_…` keys for the Lab's MCP (hash only).
 *
 * Not multi-tenant: the Lab is staff-only and platform-wide. Text only, never audio.
 */
export class CreateRoleplayLabRuns1995670000000 implements MigrationInterface {
  name = 'CreateRoleplayLabRuns1995670000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_number" integer GENERATED ALWAYS AS IDENTITY,
        "roleplay_id" varchar(80) NOT NULL,
        "roleplay_code" varchar(16),
        "roleplay_version" varchar(32) NOT NULL,
        "roleplay_title" varchar(200) NOT NULL,
        "user_id" integer,
        "language" varchar(16) NOT NULL,
        "room_name" varchar(128) NOT NULL,
        "started_at" timestamptz NOT NULL DEFAULT now(),
        "ended_at" timestamptz,
        "end_reason" varchar(80),
        "duration_s" real,
        "transcript" jsonb,
        "activity" jsonb,
        "report" jsonb,
        "trimmed" jsonb,
        "log_received_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_runs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_runs_run_number" UNIQUE ("run_number"),
        CONSTRAINT "FK_roleplay_lab_runs_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_runs_room" ON "roleplay_lab_runs" ("room_name")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_runs_code" ON "roleplay_lab_runs" ("roleplay_code", "run_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_runs_user" ON "roleplay_lab_runs" ("user_id", "run_number")`,
    );

    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_feedback" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "user_id" integer,
        "rating" smallint,
        "what_worked" text NOT NULL DEFAULT '',
        "what_to_change" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_feedback" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_feedback_run" FOREIGN KEY ("run_id")
          REFERENCES "roleplay_lab_runs" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_feedback_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_feedback_rating"
          CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_feedback_run" ON "roleplay_lab_feedback" ("run_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_agent_keys" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "owner_id" integer NOT NULL,
        "label" varchar(80) NOT NULL,
        "key_hash" varchar(64) NOT NULL,
        "key_prefix" varchar(12) NOT NULL,
        "last_used_at" timestamptz,
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_agent_keys" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_agent_keys_owner" FOREIGN KEY ("owner_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_agent_keys_hash" ON "roleplay_lab_agent_keys" ("key_hash")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_agent_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_feedback"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_runs"`);
  }
}
