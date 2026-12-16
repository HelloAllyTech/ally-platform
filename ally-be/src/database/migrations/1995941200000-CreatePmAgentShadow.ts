import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 13g, piece G2: the PM Agent's LangGraph port runs in shadow beside the
 * TypeScript pipeline (docs/product-hub/notes/G2-PM-AGENT-PORT-NOTES.md).
 *
 * - `pm_agent_shadow_runs`: one row per shadowed TS run (`tsRunId` unique: the insert is the
 *   claim), with both outputs and their comparison.
 * - `pm_agent_shadow_evidence`: what the shadow's tools fetched, so the shadow never writes a
 *   `pm_agent_evidence` row and its gate can still check every cited id.
 *
 * Additive only: two new tables, no change to any existing one. Hand-written SQL.
 */
export class CreatePmAgentShadow1995941200000 implements MigrationInterface {
  name = 'CreatePmAgentShadow1995941200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pm_agent_shadow_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tsRunId" uuid NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'running',
        "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        "capUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "tsSpentUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "shadowSpentUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "inputs" jsonb,
        "tsFindings" jsonb,
        "shadowFindings" jsonb,
        "shadowLog" jsonb,
        "comparison" jsonb,
        "error" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pm_agent_shadow_runs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_pm_agent_shadow_runs_ts_run" UNIQUE ("tsRunId"),
        CONSTRAINT "CHK_pm_agent_shadow_runs_status" CHECK ("status" IN ('running', 'finished', 'failed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_pm_agent_shadow_runs_status" ON "pm_agent_shadow_runs" ("status")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pm_agent_shadow_evidence" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "shadowRunId" uuid NOT NULL,
        "source" varchar(32) NOT NULL,
        "kind" varchar(32) NOT NULL,
        "label" varchar(200) NOT NULL,
        "excerpt" text NOT NULL,
        "fetchedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pm_agent_shadow_evidence" PRIMARY KEY ("id"),
        CONSTRAINT "FK_pm_agent_shadow_evidence_run" FOREIGN KEY ("shadowRunId")
          REFERENCES "pm_agent_shadow_runs" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_pm_agent_shadow_evidence_run" ON "pm_agent_shadow_evidence" ("shadowRunId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pm_agent_shadow_evidence"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "pm_agent_shadow_runs"`);
  }
}
