import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * An interview run can be `researching` (12-23): its question has been asked and it is still
 * looking things up. Widens the status check, nothing else. The one-run-per-idea index covers only
 * `running`, so a new pass may start while an earlier one is still researching.
 */
export class AllowProductHubResearchingRuns1996570000000 implements MigrationInterface {
  name = 'AllowProductHubResearchingRuns1996570000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.allow(queryRunner, [
      'running',
      'researching',
      'finished',
      'budget_spent',
      'failed',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "product_hub_interview_runs" SET "status" = 'finished' WHERE "status" = 'researching'`,
    );
    await this.allow(queryRunner, [
      'running',
      'finished',
      'budget_spent',
      'failed',
    ]);
  }

  private async allow(
    queryRunner: QueryRunner,
    statuses: string[],
  ): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_interview_runs_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" ADD CONSTRAINT "CHK_product_hub_interview_runs_status"
         CHECK ("status" IN (${statuses.map((s) => `'${s}'`).join(', ')}))`,
    );
  }
}
