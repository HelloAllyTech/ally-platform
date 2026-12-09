import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10d: a Hub-born Opportunity's lifecycle (stage, released, not pursuing,
 * archived) and details (planned month, size, goal), and its comments. An imported Opportunity
 * keeps all of these on its old `roadmap_opportunities` row, read and written through the old
 * services; these columns stay empty for it.
 *
 * The Opportunity event kinds widen for the new actions, and the Hub notification kinds gain
 * `mentioned` (someone @mentioned you in a comment).
 *
 * Additive only: nullable columns on a Hub table, one new Hub table and two widened CHECKs on Hub
 * tables. No data changes, and no old Roadmap table is touched. `down` deletes the rows only the
 * new kinds allow, narrows the CHECKs back and drops what `up` added.
 */
export class AddProductHubOpportunityLifecycle1994960000000 implements MigrationInterface {
  name = 'AddProductHubOpportunityLifecycle1994960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        ADD COLUMN IF NOT EXISTS "stageOverride" varchar(20),
        ADD COLUMN IF NOT EXISTS "stageOverrideBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "stageOverrideAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "releasedAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "releasedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "notPursuingReason" varchar(500),
        ADD COLUMN IF NOT EXISTS "notPursuingAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "notPursuingBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "archivedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "plannedMonth" varchar(7),
        ADD COLUMN IF NOT EXISTS "size" varchar(4),
        ADD COLUMN IF NOT EXISTS "goalId" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        ADD CONSTRAINT "CHK_product_hub_opportunities_stage_override"
        CHECK ("stageOverride" IS NULL OR "stageOverride" IN ('to_build', 'building', 'released')),
        ADD CONSTRAINT "CHK_product_hub_opportunities_size"
        CHECK ("size" IS NULL OR "size" IN ('s', 'm', 'l', 'xl', 'xxl')),
        ADD CONSTRAINT "CHK_product_hub_opportunities_month"
        CHECK ("plannedMonth" IS NULL OR "plannedMonth" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_opportunity_comments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "opportunityId" uuid NOT NULL REFERENCES "product_hub_opportunities"("id") ON DELETE CASCADE,
        "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "body" varchar(4000) NOT NULL,
        "mentionUserIds" integer[] NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_product_hub_opportunity_comments" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_opportunity_comments_opp" ON "product_hub_opportunity_comments" ("opportunityId", "createdAt")`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_opportunity_events" DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunity_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunity_events" ADD CONSTRAINT "CHK_product_hub_opportunity_events_kind"
        CHECK ("kind" IN ('generated', 'moved_back', 'returned', 'leader_chosen', 'leader_changed',
                          'stage_set', 'released', 'not_pursuing', 'reopened', 'archived',
                          'unarchived', 'details_edited', 'leader_removed', 'handed_over'))`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn',
                          'opportunity', 'leading', 'choose_leader', 'mentioned'))`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_notifications" WHERE "kind" = 'mentioned'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn',
                          'opportunity', 'leading', 'choose_leader'))`);
    await queryRunner.query(
      `DELETE FROM "product_hub_opportunity_events" WHERE "kind" NOT IN ('generated', 'moved_back', 'returned', 'leader_chosen', 'leader_changed')`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_opportunity_events" DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunity_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunity_events" ADD CONSTRAINT "CHK_product_hub_opportunity_events_kind"
        CHECK ("kind" IN ('generated', 'moved_back', 'returned', 'leader_chosen', 'leader_changed'))`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_opportunity_comments"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_month",
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_size",
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_stage_override",
        DROP COLUMN IF EXISTS "goalId",
        DROP COLUMN IF EXISTS "size",
        DROP COLUMN IF EXISTS "plannedMonth",
        DROP COLUMN IF EXISTS "archivedBy",
        DROP COLUMN IF EXISTS "archivedAt",
        DROP COLUMN IF EXISTS "notPursuingBy",
        DROP COLUMN IF EXISTS "notPursuingAt",
        DROP COLUMN IF EXISTS "notPursuingReason",
        DROP COLUMN IF EXISTS "releasedBy",
        DROP COLUMN IF EXISTS "releasedAt",
        DROP COLUMN IF EXISTS "stageOverrideAt",
        DROP COLUMN IF EXISTS "stageOverrideBy",
        DROP COLUMN IF EXISTS "stageOverride"
    `);
  }
}
