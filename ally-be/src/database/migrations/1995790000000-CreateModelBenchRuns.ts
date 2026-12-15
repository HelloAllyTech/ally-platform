import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH1 (14 Dec 2026): the test bench's runs (Good Bots admin → Models & routing → Test bench),
 * kept so they can be compared. Ids and numbers only. Each route a run measured has its own id
 * in `model_calls.bench_run_id`, so its calls never mix with live traffic.
 */
export class CreateModelBenchRuns1995790000000 implements MigrationInterface {
  name = 'CreateModelBenchRuns1995790000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "model_bench_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "status" varchar(16) NOT NULL,
        "chatbot_id" uuid NOT NULL,
        "config" jsonb NOT NULL,
        "estimate" jsonb NOT NULL,
        "progress" jsonb NOT NULL DEFAULT '{}',
        "results" jsonb NOT NULL DEFAULT '{}',
        "error" varchar(200) NULL,
        "created_by" int NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "finished_at" timestamptz NULL,
        CONSTRAINT "PK_model_bench_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_model_bench_runs_status" CHECK ("status" IN ('running', 'done', 'failed', 'cancelled'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_bench_runs_created" ON "model_bench_runs" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "model_bench_runs"`);
  }
}
