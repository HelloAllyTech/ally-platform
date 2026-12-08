import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 08: Opportunities, their leader and their updates.
 *
 *  - `product_hub_opportunities`: one row per idea that became an Opportunity (when every needed
 *    piece locked). Its `code` comes from the old Roadmap's `roadmap_opportunity_code_seq`
 *    (plan.md HP1: codes carry on the `OPP-` sequence; `nextval` only, no old table is written).
 *    An idea keeps its code if a piece is reopened and it locks again.
 *  - `product_hub_opportunity_events`: generated, moved back, returned, leader chosen or changed.
 *    Every leader change is logged here with who made it.
 *  - `product_hub_notifications`' kind CHECK gains `opportunity` (your idea is an Opportunity),
 *    `leading` (you lead it) and `choose_leader` (you choose its leader), and the table gains a
 *    nullable `emailedAt` so the daily email carries each of those once.
 *
 * Additive only: two new Hub tables, a widened CHECK and a nullable column on a Hub table. Nothing
 * outside the Hub is touched. `down` removes the new notifications, narrows the CHECK, moves any
 * Opportunity idea back to In interview and drops what `up` added. A consumed sequence value is
 * never given back (gaps in `OPP-` codes are expected; see 1940600000000).
 */
export class CreateProductHubOpportunities1994690000000 implements MigrationInterface {
  name = 'CreateProductHubOpportunities1994690000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_opportunities" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "code" varchar(20) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'active',
        "leaderUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "leaderChosenBy" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "leaderChosenAt" timestamptz NULL,
        "becameAt" timestamptz NOT NULL DEFAULT now(),
        "lockedAt" timestamptz NOT NULL DEFAULT now(),
        "revisitedAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_hub_opportunities_idea" UNIQUE ("ideaId"),
        CONSTRAINT "UQ_product_hub_opportunities_code" UNIQUE ("code"),
        CONSTRAINT "CHK_product_hub_opportunities_status"
          CHECK ("status" IN ('active', 'revisiting'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_opportunities_became"
         ON "product_hub_opportunities" ("becameAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_opportunity_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "opportunityId" uuid NOT NULL REFERENCES "product_hub_opportunities"("id") ON DELETE CASCADE,
        "kind" varchar(20) NOT NULL,
        "actorUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_opportunity_events_kind"
          CHECK ("kind" IN ('generated', 'moved_back', 'returned', 'leader_chosen', 'leader_changed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_opportunity_events_opp"
         ON "product_hub_opportunity_events" ("opportunityId", "createdAt")`,
    );

    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn',
                          'opportunity', 'leading', 'choose_leader'))`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" ADD COLUMN IF NOT EXISTS "emailedAt" timestamptz NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_notifications" WHERE "kind" IN ('opportunity', 'leading', 'choose_leader')`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP COLUMN IF EXISTS "emailedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn'))`);
    // Without Opportunities an idea whose pieces all locked is back In interview, as before.
    await queryRunner.query(
      `UPDATE "product_hub_ideas" SET "state" = 'in_interview' WHERE "state" = 'opportunity'`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_opportunity_events"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_opportunities"`);
  }
}
