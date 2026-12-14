import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH1 (14 Dec 2026): the call log. One row per Good Bots model call: what was
 * used (job, model, provider, route, privacy level, tokens, cost, time) and what
 * happened (ok or failed, fallback, and the outcome links: answered or declined,
 * handed over, asked again, thumbs, test and judge scores).
 *
 * No prompt text, reply text or key, ever: ids and numbers only. Kept 13 months
 * by the daily `model-call-log-retention` task. Indexed for "cost by bot this
 * month", "cost by job this week" and the nightly judge's sample. A test bench
 * run's calls carry its id (`bench_run_id`), so live traffic never mixes in.
 */
export class CreateModelCalls1995720000000 implements MigrationInterface {
  name = 'CreateModelCalls1995720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_calls" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "occurred_at" timestamptz NOT NULL DEFAULT now(),
        "account_id" int NULL,
        "chatbot_id" uuid NULL,
        "conversation_id" uuid NULL,
        "run_id" varchar(80) NULL,
        "message_id" uuid NULL,
        "job" varchar(80) NOT NULL,
        "kind" varchar(16) NOT NULL DEFAULT 'completion',
        "model_requested" varchar(120) NULL,
        "model_served" varchar(120) NULL,
        "provider_served" varchar(60) NULL,
        "route" varchar(32) NOT NULL,
        "privacy_level" varchar(16) NULL,
        "own_model" boolean NOT NULL DEFAULT false,
        "own_model_overridden" varchar(120) NULL,
        "input_tokens" int NOT NULL DEFAULT 0,
        "output_tokens" int NOT NULL DEFAULT 0,
        "cached_tokens" int NULL,
        "reasoning_tokens" int NULL,
        "audio_ms" int NULL,
        "cost_micros" bigint NULL,
        "cost_source" varchar(16) NULL,
        "latency_ms" int NULL,
        "ok" boolean NOT NULL DEFAULT true,
        "error_code" varchar(40) NULL,
        "fallback_used" boolean NOT NULL DEFAULT false,
        "router_version" varchar(20) NOT NULL,
        "bot_language" varchar(16) NULL,
        "template_type" varchar(40) NULL,
        "outcome" varchar(16) NULL,
        "handed_over" boolean NULL,
        "asked_again" boolean NULL,
        "thumbs" varchar(8) NULL,
        "test_score" real NULL,
        "judge_score" real NULL,
        "judge_reasons" jsonb NULL,
        "judge_model" varchar(120) NULL,
        "judge_version" varchar(20) NULL,
        "judged_at" timestamptz NULL,
        "bench_run_id" uuid NULL,
        CONSTRAINT "PK_model_calls" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_model_calls_route" CHECK ("route" IN ('openrouter', 'direct', 'emergency_direct', 'crisis_direct_fallback')),
        CONSTRAINT "CHK_model_calls_privacy_level" CHECK ("privacy_level" IS NULL OR "privacy_level" IN ('strict', 'standard', 'open')),
        CONSTRAINT "CHK_model_calls_outcome" CHECK ("outcome" IS NULL OR "outcome" IN ('answered', 'declined')),
        CONSTRAINT "CHK_model_calls_thumbs" CHECK ("thumbs" IS NULL OR "thumbs" IN ('up', 'down'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_occurred_at" ON "model_calls" ("occurred_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_chatbot_occurred" ON "model_calls" ("chatbot_id", "occurred_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_job_occurred" ON "model_calls" ("job", "occurred_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_run" ON "model_calls" ("run_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_bench_run" ON "model_calls" ("bench_run_id") WHERE "bench_run_id" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "model_calls"`);
  }
}
