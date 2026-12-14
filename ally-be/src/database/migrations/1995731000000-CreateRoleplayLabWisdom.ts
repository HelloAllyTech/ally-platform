import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Roleplay Lab's private wisdom store (ally-ai-learn/docs/roleplay-lab-wisdom.md).
 *
 *  - `roleplay_lab_line_ratings`     a staff member's real / not real verdict on one character
 *                                    line of a run, with a reason and the line's situation
 *  - `roleplay_lab_turn_labels`      the micro-skill behaviours a staff member heard in one
 *                                    counselor turn: the observer's gold set
 *  - `roleplay_lab_ledger_entries`   revisions and lessons, with their prose, tags, confidence
 *                                    and re-check flag (the repo keeps only ids and statuses)
 *  - `roleplay_lab_evidence`         evidence and counter-evidence for a ledger entry
 *  - `roleplay_lab_failures`         classified failure records (FAIL-n), one taxonomy
 *  - `roleplay_lab_experiments`      variant results (VAR-n) and builder-benchmark rounds (BENCH-n)
 *  - `roleplay_lab_benchmark_briefs` the benchmark's private held-out briefs and cases
 *  - `roleplay_lab_judge_verdicts`   automatic judges' verdicts on staff-rated lines, to calibrate them
 *
 * And `roleplay_lab_agent_keys.scope`: `read` (as every key so far) or `write`, which the
 * MCP's write tools need.
 *
 * Not multi-tenant: the Lab is staff-only and platform-wide. No migration or seed carries any
 * of this data: it is written by staff and Claude Code, and imported from the deployed worker.
 */
export class CreateRoleplayLabWisdom1995731000000 implements MigrationInterface {
  name = 'CreateRoleplayLabWisdom1995731000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "roleplay_lab_agent_keys"
        ADD COLUMN "scope" varchar(8) NOT NULL DEFAULT 'read',
        ADD CONSTRAINT "CHK_roleplay_lab_agent_keys_scope" CHECK ("scope" IN ('read', 'write'))
    `);
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_line_ratings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "seq" integer NOT NULL,
        "user_id" integer,
        "verdict" varchar(16) NOT NULL,
        "reason" varchar(32),
        "note" text NOT NULL DEFAULT '',
        "situation" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_line_ratings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_line_ratings_run" FOREIGN KEY ("run_id")
          REFERENCES "roleplay_lab_runs" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_line_ratings_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_line_ratings_verdict"
          CHECK ("verdict" IN ('real', 'not_real'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_line_ratings_line_user" ON "roleplay_lab_line_ratings" ("run_id", "seq", "user_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_turn_labels" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "seq" integer NOT NULL,
        "user_id" integer,
        "behaviours" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "note" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_turn_labels" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_turn_labels_run" FOREIGN KEY ("run_id")
          REFERENCES "roleplay_lab_runs" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_turn_labels_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_turn_labels_turn_user" ON "roleplay_lab_turn_labels" ("run_id", "seq", "user_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_ledger_entries" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(16) NOT NULL,
        "ref" varchar(40) NOT NULL,
        "target" varchar(16) NOT NULL,
        "version" varchar(32),
        "status" varchar(16) NOT NULL,
        "title" varchar(300) NOT NULL DEFAULT '',
        "fields" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "tags" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "confidence" real,
        "recheck_reason" varchar(200),
        "source" varchar(16) NOT NULL,
        "written_by_user_id" integer,
        "written_by_key_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_ledger_entries" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_ledger_entries_user" FOREIGN KEY ("written_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_ledger_entries_kind" CHECK ("kind" IN ('revision', 'lesson'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_ledger_ref" ON "roleplay_lab_ledger_entries" ("ref")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_ledger_target" ON "roleplay_lab_ledger_entries" ("target", "kind")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_evidence" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "entry_id" uuid NOT NULL,
        "kind" varchar(16) NOT NULL,
        "ref" varchar(120) NOT NULL DEFAULT '',
        "summary" text NOT NULL DEFAULT '',
        "supports" boolean NOT NULL DEFAULT true,
        "observed_at" timestamptz NOT NULL,
        "written_by_user_id" integer,
        "written_by_key_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_evidence" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_evidence_entry" FOREIGN KEY ("entry_id")
          REFERENCES "roleplay_lab_ledger_entries" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_evidence_user" FOREIGN KEY ("written_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_evidence_entry" ON "roleplay_lab_evidence" ("entry_id", "observed_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_failures" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "number" integer GENERATED ALWAYS AS IDENTITY,
        "kind" varchar(32) NOT NULL,
        "source" varchar(16) NOT NULL,
        "source_ref" varchar(160) NOT NULL,
        "roleplay_code" varchar(16),
        "roleplay_version" varchar(32),
        "run_ref" varchar(40),
        "seq" integer,
        "ingredients" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "quote" text NOT NULL DEFAULT '',
        "detail" text NOT NULL DEFAULT '',
        "situation" jsonb,
        "written_by_user_id" integer,
        "written_by_key_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_failures" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_failures_number" UNIQUE ("number"),
        CONSTRAINT "FK_roleplay_lab_failures_user" FOREIGN KEY ("written_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_failures_source" ON "roleplay_lab_failures" ("source", "source_ref")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_failures_kind" ON "roleplay_lab_failures" ("kind", "created_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_experiments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "number" integer GENERATED ALWAYS AS IDENTITY,
        "kind" varchar(16) NOT NULL,
        "subject" varchar(16) NOT NULL,
        "revision_ref" varchar(40),
        "sides" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "results" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "verdict" text NOT NULL DEFAULT '',
        "runs" integer NOT NULL DEFAULT 0,
        "cost_usd" real,
        "written_by_user_id" integer,
        "written_by_key_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_experiments" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_experiments_number" UNIQUE ("number"),
        CONSTRAINT "FK_roleplay_lab_experiments_user" FOREIGN KEY ("written_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_experiments_kind" CHECK ("kind" IN ('variant', 'benchmark'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_experiments_kind" ON "roleplay_lab_experiments" ("kind", "created_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_benchmark_briefs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "code" varchar(16) NOT NULL,
        "title" varchar(200) NOT NULL,
        "brief" text NOT NULL,
        "held_out_cases" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "written_by_key_id" uuid,
        "written_by_user_id" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_benchmark_briefs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_benchmark_briefs_code" UNIQUE ("code"),
        CONSTRAINT "FK_roleplay_lab_benchmark_briefs_user" FOREIGN KEY ("written_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_judge_verdicts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "seq" integer NOT NULL,
        "judge" varchar(16) NOT NULL,
        "judge_version" varchar(80) NOT NULL,
        "verdict" varchar(16) NOT NULL,
        "reason" varchar(32),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_judge_verdicts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_judge_verdicts_run" FOREIGN KEY ("run_id")
          REFERENCES "roleplay_lab_runs" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_roleplay_lab_judge_verdicts_verdict"
          CHECK ("verdict" IN ('real', 'not_real'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_judge_verdicts_line" ON "roleplay_lab_judge_verdicts" ("run_id", "seq", "judge", "judge_version")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'roleplay_lab_judge_verdicts',
      'roleplay_lab_benchmark_briefs',
      'roleplay_lab_experiments',
      'roleplay_lab_failures',
      'roleplay_lab_evidence',
      'roleplay_lab_ledger_entries',
      'roleplay_lab_turn_labels',
      'roleplay_lab_line_ratings',
    ])
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    await queryRunner.query(`
      ALTER TABLE "roleplay_lab_agent_keys"
        DROP CONSTRAINT IF EXISTS "CHK_roleplay_lab_agent_keys_scope",
        DROP COLUMN IF EXISTS "scope"
    `);
  }
}
