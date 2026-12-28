import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Hub agent's daily minimum (12-25, owner), additive only: a generation run can be a
 * `daily_min` run, and there is at most one per IST day (two ticks at once can't both start it).
 */
export class AddProductHubDailyMinimumRuns1996610000000 implements MigrationInterface {
  name = 'AddProductHubDailyMinimumRuns1996610000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_generation_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_generation_runs_trigger"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_generation_runs" ADD CONSTRAINT "CHK_product_hub_generation_runs_trigger"
        CHECK ("trigger" IN ('schedule', 'manual', 'candidate', 'new_notes', 'daily_min'))`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_generation_runs_daily_min"
        ON "product_hub_generation_runs" ("scheduledFor") WHERE "trigger" = 'daily_min'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The widened trigger check stays: narrowing would fail on rows that use it.
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_product_hub_generation_runs_daily_min"`,
    );
  }
}
