import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 03 (docs/product-hub/chunks/chunk-03.md): the Old Roadmap dry run's own two
 * tables. Additive only: no existing table, column, constraint or grant changes, and nothing is
 * seeded. The only foreign key is between the two new tables. Every CHECK's values are also in
 * src/product-hub/old-roadmap/old-roadmap.constants.ts.
 *
 * - `product_hub_assessment_runs`: one dry run, its versions, estimate, cap and cost.
 * - `product_hub_assessment_items`: how one old item would come across in that run, and the
 *   owner's override.
 */
export class CreateProductHubAssessment1994530000000 implements MigrationInterface {
  name = 'CreateProductHubAssessment1994530000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_assessment_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "status" varchar(20) NOT NULL,
        "criteriaVersions" jsonb NOT NULL,
        "matrixVersion" integer,
        "model" varchar(80),
        "capUsd" numeric(10,4) NOT NULL,
        "estimateUsd" numeric(10,4) NOT NULL,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "itemCount" integer NOT NULL DEFAULT 0,
        "toGradeCount" integer NOT NULL DEFAULT 0,
        "gradedCount" integer NOT NULL DEFAULT 0,
        "error" text,
        "startedBy" integer NOT NULL,
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_assessment_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_assessment_runs_status" CHECK ("status" IN
          ('running', 'done', 'stopped_at_cap', 'stopped', 'interrupted', 'failed'))
      )`);
    // At most one run at a time.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_assessment_runs_running"
         ON "product_hub_assessment_runs" ("status") WHERE "status" = 'running'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_assessment_runs_created"
         ON "product_hub_assessment_runs" ("createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_assessment_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "runId" uuid NOT NULL,
        "opportunityId" uuid NOT NULL,
        "code" varchar(20) NOT NULL,
        "title" text NOT NULL,
        "oldType" varchar(10) NOT NULL,
        "oldStage" varchar(20) NOT NULL,
        "oldPlanStage" varchar(16),
        "oldReviewState" varchar(10),
        "ownerUserId" integer,
        "typeKey" varchar(60) NOT NULL,
        "landing" varchar(12) NOT NULL,
        "landingReason" varchar(30) NOT NULL,
        "alsoMatched" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "requirements" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "graded" boolean NOT NULL DEFAULT false,
        "skipReason" varchar(20),
        "verdicts" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "pendingQuestions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "sources" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "overrideLanding" varchar(12),
        "leftOut" boolean NOT NULL DEFAULT false,
        "looksRight" boolean NOT NULL DEFAULT false,
        "reviewedBy" integer,
        "reviewedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_assessment_items" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_assessment_items_run_opp" UNIQUE ("runId", "opportunityId"),
        CONSTRAINT "FK_product_hub_assessment_items_run" FOREIGN KEY ("runId")
          REFERENCES "product_hub_assessment_runs"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_product_hub_assessment_items_landing" CHECK ("landing" IN ('note', 'opportunity', 'idea')),
        CONSTRAINT "CHK_product_hub_assessment_items_override" CHECK
          ("overrideLanding" IS NULL OR "overrideLanding" IN ('note', 'opportunity', 'idea')),
        CONSTRAINT "CHK_product_hub_assessment_items_reason" CHECK ("landingReason" IN
          ('archived', 'declined', 'released', 'building_or_later', 'thin_and_stale', 'everything_else')),
        CONSTRAINT "CHK_product_hub_assessment_items_skip" CHECK ("skipReason" IS NULL OR "skipReason" IN
          ('note', 'end_person_text', 'not_reached', 'grading_failed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_assessment_items_run_landing"
         ON "product_hub_assessment_items" ("runId", "landing")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_assessment_items"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_assessment_runs"`,
    );
  }
}
