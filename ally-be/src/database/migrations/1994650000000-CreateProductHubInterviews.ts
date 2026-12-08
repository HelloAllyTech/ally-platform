import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 06: interview state (plan.md HP4). Two new tables, FKs only to `users` and Hub
 * tables. A question can wait days on its person with no graph running; every run of the Idea
 * agent starts from these rows.
 *
 *  - `product_hub_interview_runs`: one Idea agent run on one piece (fast or deep pass), what it
 *    found by research (quotable later), its spend and its steps. At most one running run per idea
 *    (one writer per idea, a partial unique index).
 *  - `product_hub_interview_questions`: the cards asked, and how they were answered (answered, Not
 *    sure, Skip). At most one card waiting per idea (one card at a time, a partial unique index).
 *
 * Additive only: no existing table, column, constraint, grant or seed changes. `down` drops both.
 */
export class CreateProductHubInterviews1994650000000 implements MigrationInterface {
  name = 'CreateProductHubInterviews1994650000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_interview_runs" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "ideaPieceId" uuid NOT NULL REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        "pass" varchar(8) NOT NULL,
        "trigger" varchar(12) NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'running',
        "startedByUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "capUsd" numeric(10,4) NOT NULL,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "research" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "steps" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "toolCalls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "outcome" jsonb NULL,
        "error" text NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "finishedAt" timestamptz NULL,
        CONSTRAINT "CHK_product_hub_interview_runs_pass" CHECK ("pass" IN ('fast', 'deep')),
        CONSTRAINT "CHK_product_hub_interview_runs_trigger"
          CHECK ("trigger" IN ('start', 'answer', 'not_sure', 'skip', 'retry')),
        CONSTRAINT "CHK_product_hub_interview_runs_status"
          CHECK ("status" IN ('running', 'finished', 'budget_spent', 'failed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_interview_runs_idea"
         ON "product_hub_interview_runs" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_interview_runs_one_running"
         ON "product_hub_interview_runs" ("ideaId") WHERE "status" = 'running'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_interview_runs_starter_day"
         ON "product_hub_interview_runs" ("startedByUserId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_interview_questions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "ideaPieceId" uuid NOT NULL REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        "runId" uuid NULL REFERENCES "product_hub_interview_runs"("id") ON DELETE SET NULL,
        "criterionKeys" text[] NOT NULL,
        "text" varchar(500) NOT NULL,
        "why" varchar(1000) NOT NULL,
        "researchNote" varchar(1000) NULL,
        "format" varchar(20) NOT NULL,
        "options" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(12) NOT NULL DEFAULT 'asked',
        "answer" text NULL,
        "answeredByUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "answeredAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_interview_questions_status"
          CHECK ("status" IN ('asked', 'answered', 'not_sure', 'skipped', 'withdrawn'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_interview_questions_idea"
         ON "product_hub_interview_questions" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_interview_questions_one_asked"
         ON "product_hub_interview_questions" ("ideaId") WHERE "status" = 'asked'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_interview_questions"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_interview_runs"`,
    );
  }
}
