import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The after-session integrity review: one row per roleplay session, both the work queue
 * (`status`) and its result (`flag` and the evidence). Separate from
 * `scenario_session_integrity`, which the live monitor in ally-ai-learn owns and orders by
 * its own sequence. Nothing here changes a score or a certificate.
 */
export class CreateScenarioSessionIntegrityReviews1996480000000 implements MigrationInterface {
  name = 'CreateScenarioSessionIntegrityReviews1996480000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "scenario_session_integrity_reviews" (
        "scenarioSessionId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "tenant_id" character varying NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'pending',
        "flag" character varying(32),
        "reason" text,
        "evidence" jsonb NOT NULL DEFAULT '[]',
        "rulesLevel" character varying(16),
        "screenVerdict" character varying(16),
        "verifyVerdict" character varying(16),
        "screenModel" character varying,
        "verifyModel" character varying,
        "attempts" integer NOT NULL DEFAULT 0,
        "error" text,
        CONSTRAINT "PK_scenario_session_integrity_reviews" PRIMARY KEY ("scenarioSessionId")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_scenario_session_integrity_reviews_status"
        ON "scenario_session_integrity_reviews" ("status", "createdAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_scenario_session_integrity_reviews_flag"
        ON "scenario_session_integrity_reviews" ("flag")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "scenario_session_integrity_reviews"`,
    );
  }
}
