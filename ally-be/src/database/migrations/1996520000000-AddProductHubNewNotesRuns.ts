import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Hub agent's daily check for new notes (12-23, owner), additive only: a generation run can be
 * a `new_notes` run, and there is at most one per IST day (two ticks at once can't both start it).
 */
export class AddProductHubNewNotesRuns1996520000000 implements MigrationInterface {
  name = 'AddProductHubNewNotesRuns1996520000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_generation_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_generation_runs_trigger"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_generation_runs" ADD CONSTRAINT "CHK_product_hub_generation_runs_trigger"
        CHECK ("trigger" IN ('schedule', 'manual', 'candidate', 'new_notes'))`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_generation_runs_new_notes"
        ON "product_hub_generation_runs" ("scheduledFor") WHERE "trigger" = 'new_notes'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The widened trigger check stays: narrowing would fail on rows that use it.
    await queryRunner.query(
      `DROP INDEX IF EXISTS "UQ_product_hub_generation_runs_new_notes"`,
    );
  }
}
