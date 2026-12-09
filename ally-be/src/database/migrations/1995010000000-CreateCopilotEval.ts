import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The good bot copilot's evaluation set (Good Bots phase 2): made-up bots and builder messages,
 * kept in the repo (`src/assistant-copilot/eval/cases`), played through the real copilot in a
 * sandbox, scored, and used to gate changes to the copilot's prompts.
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
 * One case played once: what the copilot did (levers changed or put on a confirm card, questions,
 * refusals), the deterministic scores, the judge's reading, metrics and the transcript. Deleted
 * with its suite. `caseId` names a case in code, so it has no FK.
 *
 * Not tenant-scoped: no row holds a real bot, a real person or a real message.
 */
export class CreateCopilotEval1995010000000 implements MigrationInterface {
  name = 'CreateCopilotEval1995010000000';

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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_eval_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_eval_suites"`);
  }
}
