import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Scoring v2 (Roleplay Pilot phase 4), shadow mode: one judgement per ended roleplay session (or
 * Scenario Report run), each rubric behaviour decided once over the whole conversation, stored
 * beside `scenario_sessions.score` and never written into it. See RoleplayScoreJudgment.
 */
export class CreateRoleplayScoreJudgments1995000000000 implements MigrationInterface {
  name = 'CreateRoleplayScoreJudgments1995000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_score_judgments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "tenant_id" character varying,
        "scenarioSessionId" uuid,
        "scenarioReportId" uuid,
        "scenarioId" integer NOT NULL,
        "status" character varying(16) NOT NULL,
        "v1Score" double precision,
        "score" integer,
        "percent" integer,
        "behaviourPoints" integer NOT NULL DEFAULT 0,
        "eventsScore" integer NOT NULL DEFAULT 0,
        "shouldDoAvailable" integer NOT NULL DEFAULT 0,
        "verdicts" jsonb NOT NULL DEFAULT '[]',
        "lines" integer NOT NULL DEFAULT 0,
        "helperLines" integer NOT NULL DEFAULT 0,
        "judgeModel" character varying NOT NULL DEFAULT '',
        "attempts" integer NOT NULL DEFAULT 1,
        "judgeRuns" integer NOT NULL DEFAULT 1,
        "error" text,
        "occurredAt" TIMESTAMP,
        CONSTRAINT "PK_roleplay_score_judgments_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_roleplay_score_judgments_subject" CHECK (
          ("scenarioSessionId" IS NULL) <> ("scenarioReportId" IS NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_score_judgments_session_model"
        ON "roleplay_score_judgments" ("scenarioSessionId", "judgeModel")
        WHERE "scenarioSessionId" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_score_judgments_report_model"
        ON "roleplay_score_judgments" ("scenarioReportId", "judgeModel")
        WHERE "scenarioReportId" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_roleplay_score_judgments_scenario"
        ON "roleplay_score_judgments" ("scenarioId", "occurredAt")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_score_judgments"`);
  }
}
