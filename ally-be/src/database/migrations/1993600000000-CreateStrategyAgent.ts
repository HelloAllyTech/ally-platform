import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Strategy Agent foundations (docs/strategy-agent/spec.md §11): every table, platform-wide (one
 * strategy for all of Ally, so no tenantId), plus the agent's Context Library grants.
 *
 * - `strategy_agent_settings`: one row (CHECK id = 1), seeded with a $200 monthly limit.
 * - `strategy_sections` / `strategy_elements`: the structured strategy model.
 * - `strategy_document_versions`: published versions with score and provenance.
 * - `strategy_evidence`: what researchers found, scrubbed, with citations.
 * - `strategy_questions`: the feed (10 live, one per slot) and its bench.
 * - `strategy_answers`: the append-only decision log.
 * - `strategy_edits`: the owner's direct edits and section comments.
 * - `strategy_issues`: gaps, conflicts and weak spots.
 * - `strategy_runs` / `strategy_run_steps`: durable runs and their audit trail.
 * - `strategy_agent_memory`: lessons about how the owner likes to be asked.
 * - `strategy_roleplay_themes`: de-identified roleplay themes (aggregates only).
 *
 * Strategy text lives only in these tables (the repo is public). Hand-written SQL.
 */
export class CreateStrategyAgent1993600000000 implements MigrationInterface {
  name = 'CreateStrategyAgent1993600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_agent_settings" (
        "id" integer NOT NULL DEFAULT 1,
        "monthlyBudgetUsd" numeric(10,2) NOT NULL DEFAULT 200,
        "models" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "answersPerDeepPass" integer NOT NULL DEFAULT 5,
        "nightlyHourIst" integer NOT NULL DEFAULT 2,
        "driftWeekday" integer NOT NULL DEFAULT 1,
        "digestWeekday" integer NOT NULL DEFAULT 1,
        "digestHourIst" integer NOT NULL DEFAULT 9,
        "recheckDays" integer NOT NULL DEFAULT 90,
        "paused" boolean NOT NULL DEFAULT false,
        "answersSinceDeepPass" integer NOT NULL DEFAULT 0,
        "ownerUserId" integer,
        "discoveryCompletedAt" TIMESTAMP WITH TIME ZONE,
        "lastNightlyDate" date,
        "lastDriftDate" date,
        "lastDigestDate" date,
        "ownerSeenVersion" integer,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_agent_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_agent_settings_single" CHECK ("id" = 1),
        CONSTRAINT "CHK_strategy_agent_settings_budget" CHECK ("monthlyBudgetUsd" >= 0),
        CONSTRAINT "CHK_strategy_agent_settings_hours" CHECK (
          "nightlyHourIst" BETWEEN 0 AND 23 AND "digestHourIst" BETWEEN 0 AND 23
          AND "driftWeekday" BETWEEN 0 AND 6 AND "digestWeekday" BETWEEN 0 AND 6)
      )`);
    await queryRunner.query(
      `INSERT INTO "strategy_agent_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_sections" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(60) NOT NULL,
        "title" varchar(120) NOT NULL,
        "purpose" text NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_sections" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_strategy_sections_key" UNIQUE ("key"),
        CONSTRAINT "CHK_strategy_sections_status" CHECK ("status" IN ('active', 'retired'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_sections_position" ON "strategy_sections" ("position")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_elements" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "sectionKey" varchar(60) NOT NULL,
        "statement" text NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'hypothesis',
        "confidence" numeric(3,2) NOT NULL DEFAULT 0.5,
        "sources" jsonb NOT NULL DEFAULT '{"answerIds":[],"editIds":[],"evidenceIds":[]}'::jsonb,
        "position" integer NOT NULL DEFAULT 0,
        "lastReviewedAt" TIMESTAMP WITH TIME ZONE,
        "recheckAfter" TIMESTAMP WITH TIME ZONE,
        "retiredAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_elements" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_elements_status" CHECK ("status" IN ('unknown', 'hypothesis', 'decided')),
        CONSTRAINT "CHK_strategy_elements_confidence" CHECK ("confidence" BETWEEN 0 AND 1)
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_elements_section" ON "strategy_elements" ("sectionKey", "position")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_document_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "version" integer NOT NULL,
        "model" jsonb NOT NULL,
        "markdown" text NOT NULL,
        "score" integer,
        "changeSummary" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "runId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_document_versions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_strategy_document_versions_version" UNIQUE ("version"),
        CONSTRAINT "CHK_strategy_document_versions_score" CHECK ("score" IS NULL OR "score" BETWEEN 0 AND 100)
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_evidence" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "sourceType" varchar(40) NOT NULL,
        "sourceRef" varchar(500) NOT NULL DEFAULT '',
        "claim" text NOT NULL,
        "excerpt" text NOT NULL DEFAULT '',
        "confidence" numeric(3,2) NOT NULL DEFAULT 0.6,
        "observedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "staleAfter" TIMESTAMP WITH TIME ZONE,
        "runId" uuid,
        "supersededAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_evidence" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_evidence_confidence" CHECK ("confidence" BETWEEN 0 AND 1)
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_evidence_source" ON "strategy_evidence" ("sourceType", "observedAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_evidence_search" ON "strategy_evidence"
         USING gin (to_tsvector('english', "claim" || ' ' || "excerpt"))`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_questions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "text" text NOT NULL,
        "why" text NOT NULL DEFAULT '',
        "topic" varchar(80) NOT NULL DEFAULT '',
        "affects" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "format" varchar(30) NOT NULL DEFAULT 'pick_one',
        "formatConfig" jsonb,
        "options" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "evidenceIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "originKind" varchar(30) NOT NULL,
        "originRef" varchar(100),
        "status" varchar(20) NOT NULL DEFAULT 'bench',
        "slot" integer,
        "score" numeric(8,4) NOT NULL DEFAULT 0,
        "scoreBreakdown" jsonb,
        "runId" uuid,
        "liveAt" TIMESTAMP WITH TIME ZONE,
        "closedAt" TIMESTAMP WITH TIME ZONE,
        "supersededReason" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_questions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_questions_status" CHECK (
          "status" IN ('bench', 'live', 'answered', 'skipped', 'not_sure', 'superseded')),
        CONSTRAINT "CHK_strategy_questions_format" CHECK (
          "format" IN ('pick_one', 'pick_several', 'rank', 'this_vs_that', 'scale', 'allocate', 'yes_no')),
        CONSTRAINT "CHK_strategy_questions_slot" CHECK (
          ("status" = 'live' AND "slot" BETWEEN 1 AND 10) OR ("status" <> 'live' AND "slot" IS NULL))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_questions_status" ON "strategy_questions" ("status", "score")`,
    );
    // One live card per slot: two answers racing to refill the same slot cannot both win.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_strategy_questions_live_slot" ON "strategy_questions" ("slot")
         WHERE "status" = 'live'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_answers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "questionId" uuid NOT NULL,
        "kind" varchar(20) NOT NULL,
        "choice" jsonb,
        "freeText" text,
        "confidence" numeric(3,2),
        "snapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "processedAt" TIMESTAMP WITH TIME ZONE,
        "createdBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_answers" PRIMARY KEY ("id"),
        CONSTRAINT "FK_strategy_answers_question" FOREIGN KEY ("questionId")
          REFERENCES "strategy_questions" ("id") ON DELETE RESTRICT,
        CONSTRAINT "CHK_strategy_answers_kind" CHECK ("kind" IN ('answer', 'not_sure', 'skip')),
        CONSTRAINT "CHK_strategy_answers_confidence" CHECK ("confidence" IS NULL OR "confidence" BETWEEN 0 AND 1)
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_answers_created" ON "strategy_answers" ("createdAt")`,
    );
    // A question is answered once: the decision log never holds two answers to one card.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_strategy_answers_question" ON "strategy_answers" ("questionId")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_edits" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(20) NOT NULL,
        "sectionKey" varchar(60) NOT NULL,
        "elementId" uuid,
        "body" text NOT NULL,
        "previous" text,
        "processedAt" TIMESTAMP WITH TIME ZONE,
        "createdBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_edits" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_edits_kind" CHECK ("kind" IN ('edit', 'comment'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_edits_created" ON "strategy_edits" ("createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_issues" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "criterion" varchar(40) NOT NULL,
        "severity" varchar(10) NOT NULL,
        "summary" text NOT NULL,
        "elementIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "evidenceIds" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(20) NOT NULL DEFAULT 'open',
        "resolvedBy" jsonb,
        "runId" uuid,
        "resolvedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_issues" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_issues_severity" CHECK ("severity" IN ('low', 'medium', 'high')),
        CONSTRAINT "CHK_strategy_issues_status" CHECK ("status" IN ('open', 'resolved', 'dismissed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_issues_status" ON "strategy_issues" ("status", "severity")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(20) NOT NULL,
        "trigger" varchar(20) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'pending',
        "input" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "checkpoint" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "reservedUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "spentUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "externalSpentUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "resumes" integer NOT NULL DEFAULT 0,
        "error" text,
        "startedAt" TIMESTAMP WITH TIME ZONE,
        "heartbeatAt" TIMESTAMP WITH TIME ZONE,
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_runs_kind" CHECK (
          "kind" IN ('discovery', 'fast', 'deep', 'drift', 'lessons', 'digest', 'themes')),
        CONSTRAINT "CHK_strategy_runs_trigger" CHECK (
          "trigger" IN ('toggle', 'answer', 'edit', 'comment', 'schedule', 'manual')),
        CONSTRAINT "CHK_strategy_runs_status" CHECK (
          "status" IN ('pending', 'running', 'done', 'failed', 'abandoned', 'budget'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_runs_status" ON "strategy_runs" ("status", "createdAt")`,
    );
    // One heavy run at a time: two deep passes would rebuild the bench against each other.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_strategy_runs_one_heavy" ON "strategy_runs" ((1))
         WHERE "status" IN ('pending', 'running') AND "kind" IN ('discovery', 'deep', 'drift')`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_run_steps" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "runId" uuid NOT NULL,
        "name" varchar(80) NOT NULL,
        "status" varchar(20) NOT NULL,
        "log" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "costUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "error" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_strategy_run_steps" PRIMARY KEY ("id"),
        CONSTRAINT "FK_strategy_run_steps_run" FOREIGN KEY ("runId")
          REFERENCES "strategy_runs" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_strategy_run_steps_run" ON "strategy_run_steps" ("runId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_agent_memory" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "statement" text NOT NULL,
        "scope" varchar(30) NOT NULL DEFAULT 'general',
        "scopeValue" varchar(80),
        "weight" numeric(4,2) NOT NULL DEFAULT 1,
        "support" integer NOT NULL DEFAULT 0,
        "consistency" numeric(3,2) NOT NULL DEFAULT 0,
        "status" varchar(20) NOT NULL DEFAULT 'proposed',
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_agent_memory" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_agent_memory_status" CHECK ("status" IN ('proposed', 'active', 'expired')),
        CONSTRAINT "CHK_strategy_agent_memory_weight" CHECK ("weight" BETWEEN 0.5 AND 1.5)
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "strategy_roleplay_themes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "theme" varchar(200) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "sessionCount" integer NOT NULL,
        "orgCount" integer NOT NULL,
        "windowStart" TIMESTAMP WITH TIME ZONE NOT NULL,
        "windowEnd" TIMESTAMP WITH TIME ZONE NOT NULL,
        "runId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_strategy_roleplay_themes" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_strategy_roleplay_themes_group" CHECK ("sessionCount" >= 10 AND "orgCount" >= 3)
      )`);

    // Context Library: the agent reads Ally's first principles and product outcomes.
    for (const collection of ['first_principles', 'product_outcomes']) {
      await queryRunner.query(
        `INSERT INTO "cl_use_case_access" ("use_case", "collection_id", "enabled", "weight")
         SELECT 'strategy_agent', $1::varchar, true, 1
          WHERE EXISTS (SELECT 1 FROM "cl_collections" WHERE "id" = $1::varchar)
         ON CONFLICT ("use_case", "collection_id") DO NOTHING`,
        [collection],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "cl_use_case_access" WHERE "use_case" = 'strategy_agent'`,
    );
    for (const table of [
      'strategy_roleplay_themes',
      'strategy_agent_memory',
      'strategy_run_steps',
      'strategy_runs',
      'strategy_issues',
      'strategy_edits',
      'strategy_answers',
      'strategy_questions',
      'strategy_evidence',
      'strategy_document_versions',
      'strategy_elements',
      'strategy_sections',
      'strategy_agent_settings',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
