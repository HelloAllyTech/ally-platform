import { MigrationInterface, QueryRunner } from 'typeorm';

/** Calls per API route per day, counts only: what the code cleanup routine reads. */
export class CreateEndpointUsageDaily1996810000000 implements MigrationInterface {
  name = 'CreateEndpointUsageDaily1996810000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "endpoint_usage_daily" (
        "day" date NOT NULL,
        "method" varchar(10) NOT NULL,
        "route" varchar(300) NOT NULL,
        "hits" integer NOT NULL DEFAULT 0,
        "refused" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_endpoint_usage_daily" PRIMARY KEY ("day", "method", "route")
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "endpoint_usage_daily"`);
  }
}
