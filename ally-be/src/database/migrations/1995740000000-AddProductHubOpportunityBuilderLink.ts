import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, the build hand-off (12-15): an accepted Opportunity is sent to Builder.
 *
 *  - `product_hub_opportunities` gains `builderSessionId` (the Builder session it was sent to,
 *    unique while set) and who sent it, when.
 *  - `product_hub_settings` gains `buildWatcherUserIds`: who is told when an Opportunity goes to
 *    build, besides its leader and its idea's owner.
 *  - The Opportunity event kinds gain `sent_to_builder`.
 *  - The Hub notification kinds gain `building` (it was sent to build) and `set_aside` (your
 *    idea's Opportunity was marked Not pursuing, and why).
 *
 * Additive only: nullable columns on a Hub table, a defaulted column on the Hub settings row and two widened CHECKs on Hub tables. No
 * `roadmap_*` or `builder_*` table is touched. `down` removes rows of the new kinds, narrows the
 * CHECKs back and drops the columns.
 */
export class AddProductHubOpportunityBuilderLink1995740000000 implements MigrationInterface {
  name = 'AddProductHubOpportunityBuilderLink1995740000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        ADD COLUMN IF NOT EXISTS "builderSessionId" uuid NULL,
        ADD COLUMN IF NOT EXISTS "builderSentAt" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "builderSentBy" int NULL`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_settings"
        ADD COLUMN IF NOT EXISTS "buildWatcherUserIds" int[] NOT NULL DEFAULT '{}'`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_opportunities_builder_session"
        ON "product_hub_opportunities" ("builderSessionId")
        WHERE "builderSessionId" IS NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_opportunity_events" DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunity_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunity_events" ADD CONSTRAINT "CHK_product_hub_opportunity_events_kind"
        CHECK ("kind" IN ('generated', 'moved_back', 'returned', 'leader_chosen', 'leader_changed',
                          'stage_set', 'released', 'not_pursuing', 'reopened', 'archived',
                          'unarchived', 'details_edited', 'leader_removed', 'handed_over',
                          'sent_to_builder'))`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn',
                          'opportunity', 'leading', 'choose_leader', 'mentioned',
                          'building', 'set_aside'))`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_notifications" WHERE "kind" IN ('building', 'set_aside')`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
        CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn',
                          'opportunity', 'leading', 'choose_leader', 'mentioned'))`);
    await queryRunner.query(
      `DELETE FROM "product_hub_opportunity_events" WHERE "kind" = 'sent_to_builder'`,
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
      `DROP INDEX IF EXISTS "UQ_product_hub_opportunities_builder_session"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "buildWatcherUserIds"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP COLUMN IF EXISTS "builderSentBy",
        DROP COLUMN IF EXISTS "builderSentAt",
        DROP COLUMN IF EXISTS "builderSessionId"`);
  }
}
