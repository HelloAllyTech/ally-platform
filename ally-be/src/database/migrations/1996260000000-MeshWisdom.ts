import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH5 §2e: shared model wisdom. Scores only: per day × job × model × privacy level × language ×
 * source, counts and averages, never text and never which account (only how many). Public
 * benchmarks entered by staff; proposals and every decision on them; and the history of Ally's
 * default model per job, so any change can be rolled back. Nothing reads these tables while
 * `MESH_WISDOM_ENABLED` is off, and nothing here changes a bot or a default by itself.
 */
export class MeshWisdom1996260000000 implements MigrationInterface {
  name = 'MeshWisdom1996260000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_wisdom_scores" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "day" date NOT NULL,
        "job" varchar(80) NOT NULL,
        "model" varchar(160) NOT NULL,
        "privacy_level" varchar(24) NOT NULL DEFAULT '',
        "language" varchar(16) NOT NULL DEFAULT '',
        "source" varchar(8) NOT NULL CHECK ("source" IN ('live', 'bench', 'public')),
        "replies" int NOT NULL DEFAULT 0,
        "accounts" int NOT NULL DEFAULT 0,
        "quality" numeric(6, 4) NULL,
        "cost_per_reply_micros" bigint NULL,
        "latency_p50_ms" int NULL,
        "latency_p95_ms" int NULL,
        "asked_again_rate" numeric(6, 4) NULL,
        "handed_over_rate" numeric(6, 4) NULL,
        "thumbs_up" int NOT NULL DEFAULT 0,
        "thumbs_down" int NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_model_wisdom_scores_key"
          UNIQUE ("day", "job", "model", "privacy_level", "language", "source")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_wisdom_scores_job_day" ON "model_wisdom_scores" ("job", "day")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_public_benchmarks" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" varchar(120) NOT NULL,
        "on_date" date NOT NULL,
        "model" varchar(160) NOT NULL,
        "job_type" varchar(80) NOT NULL,
        "score" numeric(6, 4) NOT NULL,
        "link" varchar(500) NULL,
        "entered_by" int NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_wisdom_proposals" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "job" varchar(80) NOT NULL,
        "from_model" varchar(160) NOT NULL,
        "to_model" varchar(160) NOT NULL,
        "why" varchar(12) NOT NULL CHECK ("why" IN ('cheaper', 'better')),
        "status" varchar(16) NOT NULL DEFAULT 'open'
          CHECK ("status" IN ('open', 'approved', 'rejected', 'snoozed', 'rolled_back')),
        "evidence" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "expected" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "bots" int NOT NULL DEFAULT 0,
        "rollback_plan" varchar(400) NOT NULL DEFAULT '',
        "snoozed_until" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    // One open proposal per job and target at a time.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_model_wisdom_proposals_open" ON "model_wisdom_proposals" ("job", "to_model") WHERE "status" IN ('open', 'snoozed')`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_wisdom_decisions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "proposal_id" uuid NOT NULL REFERENCES "model_wisdom_proposals" ("id") ON DELETE CASCADE,
        "action" varchar(12) NOT NULL
          CHECK ("action" IN ('approve', 'reject', 'snooze', 'rollback')),
        "by_user_id" int NOT NULL,
        "note" varchar(400) NULL,
        "at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_router_default_history" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "job" varchar(80) NOT NULL,
        "before_model" varchar(160) NULL,
        "after_model" varchar(160) NULL,
        "why" varchar(12) NOT NULL CHECK ("why" IN ('manual', 'proposal', 'rollback')),
        "proposal_id" uuid NULL,
        "by_user_id" int NOT NULL,
        "at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_router_default_history_job" ON "model_router_default_history" ("job", "at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "model_router_default_history"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "model_wisdom_decisions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "model_wisdom_proposals"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "model_public_benchmarks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "model_wisdom_scores"`);
  }
}
