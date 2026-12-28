import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-28 (owner), additive only: Decisions shows the strongest first. `rank` holds what the order
 * was worked out from (an agent's proposal keeps it on its draft, a person's on the decision).
 * `reason` is the quick reason a proposal was turned down for; `notNowAt` moves it to the back.
 */
export class AddProductHubDecisionOrder1996690000000 implements MigrationInterface {
  name = 'AddProductHubDecisionOrder1996690000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_owner_decisions"
        ADD COLUMN IF NOT EXISTS "rank" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "reason" varchar(24) NULL,
        ADD COLUMN IF NOT EXISTS "notNowAt" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "notNowBy" int NULL`);
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "rank" jsonb NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_generated_drafts" DROP COLUMN IF EXISTS "rank"`,
    );
    await q.query(`
      ALTER TABLE "product_hub_owner_decisions"
        DROP COLUMN IF EXISTS "notNowBy",
        DROP COLUMN IF EXISTS "notNowAt",
        DROP COLUMN IF EXISTS "reason",
        DROP COLUMN IF EXISTS "rank"`);
  }
}
