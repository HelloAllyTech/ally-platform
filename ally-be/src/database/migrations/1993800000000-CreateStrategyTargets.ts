import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Strategy Agent chunk 12: target organisations (docs/strategy-agent/chunks/chunk-12.md).
 *
 * - `strategy_target_orgs`: the owner's list of organisations Ally wants as clients, with the
 *   sorter's tags and the researcher's fit. Organisation-level data only: columns about people
 *   are dropped at import and never reach this table.
 * - `strategy_target_imports`: one row per CSV upload.
 * - `strategy_agent_settings`: the research share of the monthly limit, the owner's focus
 *   segment and the agent's suggested one.
 * - `strategy_runs`: two new run kinds, and at most one target run queued or running at a time.
 *
 * The list lives only in these tables (the repo is public). Hand-written SQL.
 */
export class CreateStrategyTargets1993800000000 implements MigrationInterface {
  name = 'CreateStrategyTargets1993800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_target_imports" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "fileName" varchar(200) NOT NULL,
        "rowCount" integer NOT NULL DEFAULT 0,
        "addedCount" integer NOT NULL DEFAULT 0,
        "mergedCount" integer NOT NULL DEFAULT 0,
        "skippedCount" integer NOT NULL DEFAULT 0,
        "keptColumns" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "droppedColumns" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "createdBy" integer,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_target_imports" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_target_orgs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(300) NOT NULL,
        "nameKey" varchar(300) NOT NULL,
        "website" varchar(500),
        "host" varchar(255),
        "country" varchar(100),
        "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "importId" uuid,
        "orgType" varchar(20),
        "region" varchar(20),
        "sizeBand" varchar(10),
        "trainsCounsellors" varchar(10),
        "sortNote" varchar(300),
        "sortedAt" TIMESTAMP WITH TIME ZONE,
        "fitScore" smallint,
        "fitNote" text,
        "fitSources" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "researchStatus" varchar(12),
        "researchedAt" TIMESTAMP WITH TIME ZONE,
        "researchRunId" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_target_orgs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_strategy_target_orgs_import" FOREIGN KEY ("importId")
          REFERENCES "strategy_target_imports"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_strategy_target_orgs_type" CHECK ("orgType" IS NULL OR "orgType" IN (
          'crisis_line', 'counselling', 'peer_support', 'community', 'training', 'advocacy',
          'research', 'funder', 'network', 'other')),
        CONSTRAINT "CHK_strategy_target_orgs_region" CHECK ("region" IS NULL OR "region" IN (
          'africa', 'south_asia', 'asia_pacific', 'europe', 'latin_america', 'middle_east',
          'north_america', 'global', 'unknown')),
        CONSTRAINT "CHK_strategy_target_orgs_size" CHECK (
          "sizeBand" IS NULL OR "sizeBand" IN ('small', 'medium', 'large', 'unknown')),
        CONSTRAINT "CHK_strategy_target_orgs_trains" CHECK (
          "trainsCounsellors" IS NULL OR "trainsCounsellors" IN ('yes', 'no', 'unknown')),
        CONSTRAINT "CHK_strategy_target_orgs_research" CHECK (
          "researchStatus" IS NULL OR "researchStatus" IN ('done', 'not_found', 'failed')),
        CONSTRAINT "CHK_strategy_target_orgs_fit" CHECK (
          "fitScore" IS NULL OR ("fitScore" >= 0 AND "fitScore" <= 100))
      )`);
    // A backstop for the import's own matching: never two rows for the same name, site and country.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_strategy_target_orgs_identity" ON "strategy_target_orgs"
         ("nameKey", COALESCE("host", ''), COALESCE(lower("country"), ''))`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_target_orgs_segment" ON "strategy_target_orgs" ("orgType", "region")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_target_orgs_unsorted" ON "strategy_target_orgs" ("createdAt")
         WHERE "sortedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_target_orgs_fit" ON "strategy_target_orgs" ("fitScore" DESC NULLS LAST)`,
    );

    await queryRunner.query(`
      ALTER TABLE "strategy_agent_settings"
        ADD COLUMN IF NOT EXISTS "targetResearchShare" numeric(4,2) NOT NULL DEFAULT 0.25,
        ADD COLUMN IF NOT EXISTS "targetFocus" jsonb,
        ADD COLUMN IF NOT EXISTS "targetRecommendation" jsonb`);
    await queryRunner.query(
      `ALTER TABLE "strategy_agent_settings" DROP CONSTRAINT IF EXISTS "CHK_strategy_agent_settings_research_share"`,
    );
    await queryRunner.query(`
      ALTER TABLE "strategy_agent_settings" ADD CONSTRAINT "CHK_strategy_agent_settings_research_share"
        CHECK ("targetResearchShare" >= 0 AND "targetResearchShare" <= 0.5)`);

    await queryRunner.query(
      `ALTER TABLE "strategy_runs" DROP CONSTRAINT IF EXISTS "CHK_strategy_runs_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "strategy_runs" ADD CONSTRAINT "CHK_strategy_runs_kind" CHECK ("kind" IN (
        'discovery', 'fast', 'deep', 'drift', 'lessons', 'digest', 'themes',
        'targets_sort', 'targets_research'))`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_strategy_runs_one_targets" ON "strategy_runs" ((1))
         WHERE "status" IN ('pending', 'running') AND "kind" IN ('targets_sort', 'targets_research')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_strategy_runs_one_targets"`,
    );
    // Their steps go with them (ON DELETE CASCADE).
    await queryRunner.query(
      `DELETE FROM "strategy_runs" WHERE "kind" IN ('targets_sort', 'targets_research')`,
    );
    await queryRunner.query(
      `ALTER TABLE "strategy_runs" DROP CONSTRAINT IF EXISTS "CHK_strategy_runs_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "strategy_runs" ADD CONSTRAINT "CHK_strategy_runs_kind" CHECK (
        "kind" IN ('discovery', 'fast', 'deep', 'drift', 'lessons', 'digest', 'themes'))`);
    await queryRunner.query(
      `ALTER TABLE "strategy_agent_settings" DROP CONSTRAINT IF EXISTS "CHK_strategy_agent_settings_research_share"`,
    );
    await queryRunner.query(`
      ALTER TABLE "strategy_agent_settings"
        DROP COLUMN IF EXISTS "targetRecommendation",
        DROP COLUMN IF EXISTS "targetFocus",
        DROP COLUMN IF EXISTS "targetResearchShare"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "strategy_target_orgs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "strategy_target_imports"`);
  }
}
