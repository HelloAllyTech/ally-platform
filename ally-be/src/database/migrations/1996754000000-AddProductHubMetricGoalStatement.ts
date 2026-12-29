import { MigrationInterface, QueryRunner } from 'typeorm';

/** 12-30 (owner), additive only: what the strategy said when a metric was linked to it. */
export class AddProductHubMetricGoalStatement1996754000000 implements MigrationInterface {
  name = 'AddProductHubMetricGoalStatement1996754000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_metrics" ADD COLUMN IF NOT EXISTS "goalStatement" text`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_metrics" DROP COLUMN IF EXISTS "goalStatement"`,
    );
  }
}
