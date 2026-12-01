import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Handbook P2 engine: a generation run executes on the same durable, leased queue as document
 * reading, so a deploy mid-run resumes instead of stranding it. A `generate` job points at its run.
 *
 * Additive and idempotent. Ids only: no text of any kind.
 */
export class AddHandbookJobRun1991121000000 implements MigrationInterface {
  name = 'AddHandbookJobRun1991121000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "handbook_jobs" ADD COLUMN IF NOT EXISTS "run_id" uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_jobs" DROP CONSTRAINT IF EXISTS "FK_handbook_jobs_run"
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_jobs"
        ADD CONSTRAINT "FK_handbook_jobs_run" FOREIGN KEY ("run_id")
        REFERENCES "handbook_runs"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_jobs" DROP CONSTRAINT IF EXISTS "CHK_handbook_jobs_type"
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_jobs"
        ADD CONSTRAINT "CHK_handbook_jobs_type" CHECK ("type" IN ('distil', 'generate'))
    `);
    // At most one queued or running generate job per run: a double click never runs it twice.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_handbook_jobs_run_active"
        ON "handbook_jobs" ("run_id") WHERE "run_id" IS NOT NULL AND "status" IN ('queued', 'running')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_handbook_jobs_run_active"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_jobs" DROP CONSTRAINT IF EXISTS "CHK_handbook_jobs_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_jobs" DROP CONSTRAINT IF EXISTS "FK_handbook_jobs_run"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_jobs" DROP COLUMN IF EXISTS "run_id"`,
    );
  }
}
