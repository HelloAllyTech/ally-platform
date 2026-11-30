import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap flow fixes, agents workstream (plans/roadmap-flow-fixes, US-46 / US-51 / US-56).
 *
 *  - `pm_agent_cards.status` gains `withdrawn` (US-46): a terminal "taken back" status that the
 *    agent's duplicate check ignores, so dismissing a card that could not be filed frees the
 *    idea to be proposed again. Restates the whole CHECK (the column is varchar(24)).
 *  - `roadmap_opportunities.acceptedBy` (US-51): who accepted a PM Agent card, stored apart
 *    from `createdBy` so the accepter is not the idea's author. Backfilled for existing
 *    `pm_agent` rows, whose `createdBy` has always been the accepter.
 *  - `roadmap_opportunities.source` gains `debrief` (US-56): an idea the Debrief PM agent
 *    filed from a "needs code" hand-off. Restates the whole CHECK.
 *
 * Idempotent and additive: every statement tolerates a re-run.
 */
export class RoadmapAgentsFlowFixes1990300000000 implements MigrationInterface {
  name = 'RoadmapAgentsFlowFixes1990300000000';

  // The CHECK lists are spelled out in the SQL below rather than interpolated: the
  // check-constraints-cover-enums spec reads them as text, and so does the next engineer.

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pm_agent_cards" DROP CONSTRAINT IF EXISTS "CHK_pm_agent_cards_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pm_agent_cards" ADD CONSTRAINT "CHK_pm_agent_cards_status" CHECK ("status" IN ('draft', 'open', 'accepted_pending', 'queued', 'filed', 'roadmap_archived', 'designing', 'building', 'pr_open', 'merged', 'released', 'failed', 'needs_attention', 'merged_not_released', 'handed_off', 'rejected', 'feedback_closed', 'answered', 'skipped', 'expired', 'superseded', 'withdrawn'))`,
    );

    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD COLUMN IF NOT EXISTS "acceptedBy" integer NULL`,
    );
    await queryRunner.query(
      `UPDATE "roadmap_opportunities"
          SET "acceptedBy" = "createdBy"
        WHERE "source" = 'pm_agent' AND "acceptedBy" IS NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP CONSTRAINT IF EXISTS "CHK_roadmap_opps_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD CONSTRAINT "CHK_roadmap_opps_source" CHECK ("source" IN ('staff', 'consumer', 'pm_agent', 'migrated_builder_session', 'debrief'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "roadmap_opportunities" SET "source" = 'staff' WHERE "source" = 'debrief'`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP CONSTRAINT IF EXISTS "CHK_roadmap_opps_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD CONSTRAINT "CHK_roadmap_opps_source" CHECK ("source" IN ('staff', 'consumer', 'pm_agent', 'migrated_builder_session'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "acceptedBy"`,
    );
    // A withdrawn card is a dismissed needs-you card; the nearest old status is expired.
    await queryRunner.query(
      `UPDATE "pm_agent_cards" SET "status" = 'expired' WHERE "status" = 'withdrawn'`,
    );
    await queryRunner.query(
      `ALTER TABLE "pm_agent_cards" DROP CONSTRAINT IF EXISTS "CHK_pm_agent_cards_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pm_agent_cards" ADD CONSTRAINT "CHK_pm_agent_cards_status" CHECK ("status" IN ('draft', 'open', 'accepted_pending', 'queued', 'filed', 'roadmap_archived', 'designing', 'building', 'pr_open', 'merged', 'released', 'failed', 'needs_attention', 'merged_not_released', 'handed_off', 'rejected', 'feedback_closed', 'answered', 'skipped', 'expired', 'superseded'))`,
    );
  }
}
