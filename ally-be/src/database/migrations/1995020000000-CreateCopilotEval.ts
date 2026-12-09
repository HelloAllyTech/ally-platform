import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The good bot copilot's evaluation set (Good Bots phase 2): made-up bots and builder messages,
 * played through the real copilot in a sandbox, scored, and used to gate changes to the copilot's
 * prompts. The dev cases are code (`src/assistant-copilot/eval/cases`); the holdout is rows, so it
 * is never in the public repo.
 *
 * ## copilot_eval_suites
 *
 * A set of cases (`split`: dev, holdout or all), each run `repetitions` times, with any candidate
 * prompt or model settings it was asked to try. `casesHash` fingerprints the cases it ran, so a
 * prompt gate never compares with a baseline scored on cases that have since changed. A
 * `prompt_gate` suite is also the record of a proposed change to a gated copilot prompt:
 * `candidate` goes live only when `verdict` passes, and `publishedAt` says it did.
 *
 * ## copilot_eval_runs
 *
 * One case played once: what the copilot did (the cards it proposed, questions, refusals), the
 * deterministic scores, the judge's reading, metrics and the transcript. Deleted with its suite.
 * `caseId` names a dev case in code or a holdout case by its id, so it has no FK.
 *
 * ## copilot_eval_holdout_cases
 *
 * The holdout: cases written by someone who does not tune the copilot's prompts, loaded by a
 * platform admin through the API (`PUT v1/assistant-copilot/eval/holdout`), replacing the set
 * before. `payload` is the case (made-up bot, messages, expectations); no route returns it. A
 * replaced case is archived, not deleted, so a suite that started on it can still be scored. One
 * active row per `caseId`.
 *
 * Not tenant-scoped: no row holds a real bot, a real person or a real message.
 */
export class CreateCopilotEval1995020000000 implements MigrationInterface {
  name = 'CreateCopilotEval1995020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "copilot_eval_suites" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "trigger" character varying(20) NOT NULL,
        "status" character varying(20) NOT NULL,
        "split" character varying(10) NOT NULL,
        "caseIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "casesHash" character varying(64) NOT NULL,
        "repetitions" integer NOT NULL,
        "judge" boolean NOT NULL DEFAULT true,
        "overrides" jsonb,
        "candidate" jsonb,
        "summary" jsonb,
        "verdict" jsonb,
        "publishedAt" TIMESTAMP,
        "error" text,
        "completedAt" TIMESTAMP,
        "createdBy" integer,
        "resumeCount" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_copilot_eval_suites_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_copilot_eval_suites_trigger" CHECK ("trigger" IN ('manual', 'baseline', 'prompt_gate')),
        CONSTRAINT "CHK_copilot_eval_suites_status" CHECK ("status" IN ('running', 'completed', 'errored', 'cancelled')),
        CONSTRAINT "CHK_copilot_eval_suites_split" CHECK ("split" IN ('dev', 'holdout', 'all')),
        CONSTRAINT "CHK_copilot_eval_suites_case_ids_array" CHECK (jsonb_typeof("caseIds") = 'array'),
        CONSTRAINT "CHK_copilot_eval_suites_repetitions" CHECK ("repetitions" BETWEEN 1 AND 5)
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_eval_suites_created" ON "copilot_eval_suites" ("createdAt")`,
    );

    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "copilot_eval_runs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "suiteId" uuid NOT NULL,
        "caseId" character varying(80) NOT NULL,
        "split" character varying(10) NOT NULL,
        "repetition" integer NOT NULL,
        "status" character varying(20) NOT NULL,
        "observed" jsonb,
        "scores" jsonb,
        "judge" jsonb,
        "metrics" jsonb,
        "transcript" jsonb,
        "error" text,
        "startedAt" TIMESTAMP,
        "completedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_copilot_eval_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_copilot_eval_runs_suite" FOREIGN KEY ("suiteId")
          REFERENCES "copilot_eval_suites"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_copilot_eval_runs_status" CHECK ("status" IN ('queued', 'running', 'passed', 'failed', 'errored', 'cancelled')),
        CONSTRAINT "CHK_copilot_eval_runs_split" CHECK ("split" IN ('dev', 'holdout')),
        CONSTRAINT "CHK_copilot_eval_runs_transcript_array" CHECK ("transcript" IS NULL OR jsonb_typeof("transcript") = 'array')
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_eval_runs_suite" ON "copilot_eval_runs" ("suiteId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_eval_runs_case" ON "copilot_eval_runs" ("caseId", "createdAt")`,
    );

    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "copilot_eval_holdout_cases" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caseId" character varying(80) NOT NULL,
        "payload" jsonb NOT NULL,
        "loadedBy" integer,
        "archivedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_copilot_eval_holdout_cases_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_copilot_eval_holdout_cases_payload_object" CHECK (jsonb_typeof("payload") = 'object')
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_copilot_eval_holdout_cases_active" ON "copilot_eval_holdout_cases" ("caseId") WHERE "archivedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_eval_holdout_cases_case" ON "copilot_eval_holdout_cases" ("caseId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "copilot_eval_holdout_cases"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_eval_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_eval_suites"`);
  }
}
