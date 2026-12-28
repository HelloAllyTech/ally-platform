import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Hub Roadmap's order (12-23, owner), additive only. One row per Opportunity that has a place:
 * its position, the agent's one-line reason, and who put it there when a person did. One row per
 * agent pass, so what it did and why it stopped can be read. Keyed by code: an imported
 * Opportunity keeps its old Roadmap one.
 */
export class CreateProductHubRoadmapOrder1996540000000 implements MigrationInterface {
  name = 'CreateProductHubRoadmapOrder1996540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_roadmap_order" (
        "code" varchar(20) PRIMARY KEY,
        "position" int NOT NULL,
        "reason" varchar(300),
        "pinnedBy" int,
        "pinnedAt" timestamptz,
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_roadmap_order_passes" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "status" varchar(10) NOT NULL CHECK ("status" IN ('ordered', 'failed')),
        "fingerprint" varchar(64) NOT NULL,
        "items" int NOT NULL,
        "model" varchar(120),
        "costUsd" numeric(10,5) NOT NULL DEFAULT 0,
        "error" varchar(300),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_roadmap_order_passes_created"
         ON "product_hub_roadmap_order_passes" ("createdAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_roadmap_order_passes"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_roadmap_order"`);
  }
}
