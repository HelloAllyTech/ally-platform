import { MigrationInterface, QueryRunner } from 'typeorm';

/** 12-30 (owner), additive only: a metric Ally reads by itself once a week, and how the last try went. */
export class AddProductHubMetricReadings1996753000000 implements MigrationInterface {
  name = 'AddProductHubMetricReadings1996753000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_metrics"
        ADD COLUMN IF NOT EXISTS "reading" jsonb,
        ADD COLUMN IF NOT EXISTS "nextReadAt" timestamptz,
        ADD COLUMN IF NOT EXISTS "readProblem" varchar(12)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_metrics"
        DROP COLUMN IF EXISTS "reading",
        DROP COLUMN IF EXISTS "nextReadAt",
        DROP COLUMN IF EXISTS "readProblem"`);
  }
}
